-- create community discuss
--
-- A discussion board in its own schema. communityDiscuss.categories groups
-- the threads. communityDiscuss.threads is one discussion: a title and a
-- Markdown body. communityDiscuss.replies is an answer to a thread, or an
-- answer to one of its top-level replies, so replies nest one level.
-- communityDiscuss.reactions is one person's reaction to a thread or a reply.
-- communityDiscuss.subscriptions is the people who follow a thread.
-- communityDiscuss.referenceNotices records each reference, such as #12, the
-- app has been told about, so it is told once.
--
-- A person is a row of the app's users, in another package, so every column
-- that ends in UserId is a plain id the app fills and not a foreign key. A
-- column that ends in At is an instant. A body is stored as the Markdown the
-- person wrote and never as HTML.
--
-- Every statement can run twice without error, and names only the
-- communityDiscuss schema.

create schema if not exists communityDiscuss;

-- Sets a row's updatedAt to now on every update.
create or replace function communityDiscuss.touchUpdatedAt()
returns trigger
language plpgsql
as $$
begin
  new.updatedAt = now();
  return new;
end;
$$;

-- The reactions a person can leave on a thread or a reply.
do $$
begin
  create type communityDiscuss.reactionKind as enum (
    'thumbsUp',
    'thumbsDown',
    'laugh',
    'hooray',
    'confused',
    'heart',
    'rocket',
    'eyes'
  );
exception
  when duplicate_object then null;
end;
$$;

create table if not exists communityDiscuss.categories (
  id uuid primary key default uuidGenerateV7(),
  createdAt timestamptz not null default now(),
  updatedAt timestamptz not null default now(),
  name text not null,

  -- The category's name in a URL, such as "show-and-tell".
  slug text not null,
  description text,

  -- Where the category is listed. Lower comes first.
  position integer not null default 0,

  -- Set when a moderator archives the category. An archived category keeps
  -- its threads and takes no new one. Null is a category in use.
  archivedAt timestamptz,

  constraint categoriesNameGiven check (btrim(name) <> ''),
  constraint categoriesSlugForm check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  constraint categoriesDescriptionGiven check (btrim(description) <> '')
);

create unique index if not exists categoriesSlug
  on communityDiscuss.categories (slug);

create unique index if not exists categoriesName
  on communityDiscuss.categories (lower(name));

create index if not exists categoriesPosition
  on communityDiscuss.categories (position, name);

create or replace trigger categoriesTouchUpdatedAt
  before update on communityDiscuss.categories
  for each row execute function communityDiscuss.touchUpdatedAt();

create table if not exists communityDiscuss.threads (
  id uuid primary key default uuidGenerateV7(),
  createdAt timestamptz not null default now(),
  updatedAt timestamptz not null default now(),
  categoryId uuid not null references communityDiscuss.categories (id) on delete restrict,

  -- The person who wrote the thread, a row of the app's users.
  authorUserId uuid not null,
  title text not null,
  body text not null,

  -- A pinned thread is listed before the others.
  pinned boolean not null default false,

  -- A locked thread takes no new replies.
  locked boolean not null default false,

  -- When the title or the body was last changed. Null is never.
  editedAt timestamptz,

  -- Set when a moderator or the author removes the thread. The row stays, so
  -- its replies and links to it keep working, and the body is no longer shown.
  removedAt timestamptz,
  removedByUserId uuid,
  removedReason text,

  -- The instant of the thread's latest reply, or of the thread itself when
  -- it has none. It is a function of the replies and is stored all the same,
  -- because every list of threads sorts by it and an index on it makes that
  -- sort a read of the index. The functions that add a reply set it in the
  -- same transaction as the reply.
  lastActivityAt timestamptz not null default now(),

  -- The words the search reads, kept by the database from the title and body.
  searchVector tsvector generated always as (
    setweight(to_tsvector('english', title), 'A') || setweight(to_tsvector('english', body), 'B')
  ) stored,

  constraint threadsTitleGiven check (btrim(title) <> ''),
  constraint threadsTitleLength check (char_length(title) <= 300),
  constraint threadsBodyGiven check (btrim(body) <> ''),
  constraint threadsBodyLength check (char_length(body) <= 100000),
  constraint threadsRemovedTogether check ((removedAt is null) = (removedByUserId is null)),
  constraint threadsReasonNeedsRemoval check (removedReason is null or removedAt is not null),
  constraint threadsReasonGiven check (btrim(removedReason) <> ''),
  constraint threadsActivityAfterCreation check (lastActivityAt >= createdAt)
);

create index if not exists threadsCategory
  on communityDiscuss.threads (categoryId);

create index if not exists threadsAuthor
  on communityDiscuss.threads (authorUserId);

-- The order of every list: pinned threads first, then the latest activity.
create index if not exists threadsListOrder
  on communityDiscuss.threads (pinned desc, lastActivityAt desc);

create index if not exists threadsRemoved
  on communityDiscuss.threads (removedAt);

create index if not exists threadsSearch
  on communityDiscuss.threads using gin (searchVector);

create or replace trigger threadsTouchUpdatedAt
  before update on communityDiscuss.threads
  for each row execute function communityDiscuss.touchUpdatedAt();

create table if not exists communityDiscuss.replies (
  id uuid primary key default uuidGenerateV7(),
  createdAt timestamptz not null default now(),
  updatedAt timestamptz not null default now(),
  threadId uuid not null references communityDiscuss.threads (id) on delete cascade,

  -- The top-level reply this one answers. Null is a reply to the thread.
  parentReplyId uuid,

  -- The person who wrote the reply, a row of the app's users.
  authorUserId uuid not null,
  body text not null,
  editedAt timestamptz,

  -- Set when a moderator or the author removes the reply. The row stays, so
  -- the replies under it keep their place.
  removedAt timestamptz,
  removedByUserId uuid,
  removedReason text,

  searchVector tsvector generated always as (to_tsvector('english', body)) stored,

  constraint repliesBodyGiven check (btrim(body) <> ''),
  constraint repliesBodyLength check (char_length(body) <= 50000),
  constraint repliesRemovedTogether check ((removedAt is null) = (removedByUserId is null)),
  constraint repliesReasonNeedsRemoval check (removedReason is null or removedAt is not null),
  constraint repliesReasonGiven check (btrim(removedReason) <> ''),
  constraint repliesNotOwnParent check (parentReplyId <> id),

  -- The pair a nested reply references, so the database holds that a reply
  -- and the reply it answers are in the same thread.
  constraint repliesIdThread unique (id, threadId)
);

do $$
begin
  alter table communityDiscuss.replies
    add constraint repliesParentInThread
    foreign key (parentReplyId, threadId)
    references communityDiscuss.replies (id, threadId)
    on delete cascade;
exception
  when duplicate_object then null;
end;
$$;

create index if not exists repliesThread
  on communityDiscuss.replies (threadId, createdAt);

create index if not exists repliesParent
  on communityDiscuss.replies (parentReplyId);

create index if not exists repliesAuthor
  on communityDiscuss.replies (authorUserId);

create index if not exists repliesSearch
  on communityDiscuss.replies using gin (searchVector);

create or replace trigger repliesTouchUpdatedAt
  before update on communityDiscuss.replies
  for each row execute function communityDiscuss.touchUpdatedAt();

-- Replies nest one level: the reply another one answers is itself a reply to
-- the thread.
create or replace function communityDiscuss.replyParentIsTopLevel()
returns trigger
language plpgsql
as $$
begin
  if new.parentReplyId is not null and exists (
    select 1
    from communityDiscuss.replies parent
    where parent.id = new.parentReplyId
      and parent.parentReplyId is not null
  ) then
    raise exception 'repliesOneLevel: a reply can only answer a top-level reply'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

create or replace trigger repliesOneLevel
  before insert or update of parentReplyId on communityDiscuss.replies
  for each row execute function communityDiscuss.replyParentIsTopLevel();

create table if not exists communityDiscuss.reactions (
  id uuid primary key default uuidGenerateV7(),
  createdAt timestamptz not null default now(),
  updatedAt timestamptz not null default now(),
  threadId uuid not null references communityDiscuss.threads (id) on delete cascade,

  -- The reply reacted to. Null is a reaction to the thread itself.
  replyId uuid,

  -- The person who reacted, a row of the app's users.
  userId uuid not null,
  kind communityDiscuss.reactionKind not null
);

do $$
begin
  alter table communityDiscuss.reactions
    add constraint reactionsReplyInThread
    foreign key (replyId, threadId)
    references communityDiscuss.replies (id, threadId)
    on delete cascade;
exception
  when duplicate_object then null;
end;
$$;

-- A person leaves each reaction once on a thread and once on a reply.
create unique index if not exists reactionsOnce
  on communityDiscuss.reactions (threadId, replyId, userId, kind) nulls not distinct;

create index if not exists reactionsReply
  on communityDiscuss.reactions (replyId);

create index if not exists reactionsUser
  on communityDiscuss.reactions (userId);

create or replace trigger reactionsTouchUpdatedAt
  before update on communityDiscuss.reactions
  for each row execute function communityDiscuss.touchUpdatedAt();

create table if not exists communityDiscuss.subscriptions (
  threadId uuid not null references communityDiscuss.threads (id) on delete cascade,

  -- The person following the thread, a row of the app's users.
  userId uuid not null,
  createdAt timestamptz not null default now(),
  updatedAt timestamptz not null default now(),

  primary key (threadId, userId)
);

create index if not exists subscriptionsUser
  on communityDiscuss.subscriptions (userId);

create or replace trigger subscriptionsTouchUpdatedAt
  before update on communityDiscuss.subscriptions
  for each row execute function communityDiscuss.touchUpdatedAt();

create table if not exists communityDiscuss.referenceNotices (
  id uuid primary key default uuidGenerateV7(),
  createdAt timestamptz not null default now(),
  updatedAt timestamptz not null default now(),
  threadId uuid not null references communityDiscuss.threads (id) on delete cascade,

  -- The reply that holds the reference. Null is the thread's own body.
  replyId uuid references communityDiscuss.replies (id) on delete cascade,

  -- The reference as written, such as "#12".
  token text not null,

  constraint referenceNoticesTokenGiven check (btrim(token) <> '')
);

-- The app is told about a reference once for each post that holds it.
create unique index if not exists referenceNoticesOnce
  on communityDiscuss.referenceNotices (threadId, replyId, token) nulls not distinct;

create index if not exists referenceNoticesReply
  on communityDiscuss.referenceNotices (replyId);

create or replace trigger referenceNoticesTouchUpdatedAt
  before update on communityDiscuss.referenceNotices
  for each row execute function communityDiscuss.touchUpdatedAt();
