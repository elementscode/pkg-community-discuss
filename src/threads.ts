import { NotFoundError, ValidationError, db, sql } from "@elements/app";
import { findCategory } from "./categories";
import {
  discussHooks,
  discussOptions,
  findReferences,
  reportReferenced,
  reportReplied,
  reportThreadCreated,
} from "./configure";
import { NewReply, NewThread, Reply, Thread, ThreadFilter, ThreadSummary } from "./models";

const TITLE_LENGTH = 300;

const THREAD_BODY_LENGTH = 100000;

const REPLY_BODY_LENGTH = 50000;

function threadColumns() {
  return sql`
    t.id,
    t.createdAt,
    t.categoryId,
    t.authorUserId,
    t.title,
    t.body,
    t.pinned,
    t.locked,
    t.editedAt,
    t.removedAt,
    t.removedByUserId,
    t.removedReason,
    t.lastActivityAt
  `;
}

function replyColumns() {
  return sql`
    r.id,
    r.createdAt,
    r.threadId,
    r.parentReplyId,
    r.authorUserId,
    r.body,
    r.editedAt,
    r.removedAt,
    r.removedByUserId,
    r.removedReason
  `;
}

/**
 * The threads as a list shows them, each with its category, the number of
 * its replies that are not removed and who wrote the latest of them. The
 * counts are worked out here and stored nowhere.
 *
 * @server
 */
export function threadSummaries() {
  return sql`
    select
      t.id,
      t.createdAt,
      t.categoryId,
      c.name as categoryName,
      c.slug as categorySlug,
      t.authorUserId,
      t.title,
      t.pinned,
      t.locked,
      t.removedAt,
      t.lastActivityAt,
      (
        select count(*)::int
        from communityDiscuss.replies r
        where
          r.threadId = t.id
          and r.removedAt is null
      ) as replyCount,
      (
        select r.authorUserId
        from communityDiscuss.replies r
        where
          r.threadId = t.id
          and r.removedAt is null
        order by
          r.createdAt desc,
          r.id desc
        limit 1
      ) as lastReplyUserId
    from communityDiscuss.threads t
    join communityDiscuss.categories c on c.id = t.categoryId
  `;
}

/* The title as stored. Throws when it is blank or too long. */
function checkedTitle(title: string): string {
  const trimmed = title.trim();

  if (trimmed === "") {
    throw new ValidationError("Give the thread a title.");
  }

  if (trimmed.length > TITLE_LENGTH) {
    throw new ValidationError(`A title is at most ${TITLE_LENGTH} characters.`);
  }

  return trimmed;
}

/* The body as stored. Throws when it is blank or too long. */
function checkedBody(body: string, limit: number): string {
  const trimmed = body.trim();

  if (trimmed === "") {
    throw new ValidationError("Write something first.");
  }

  if (trimmed.length > limit) {
    throw new ValidationError(`A post is at most ${limit} characters.`);
  }

  return trimmed;
}

/* The reason a post was removed as stored: null when none was given. */
function reasonOf(reason: string | null | undefined): string | null {
  const trimmed = (reason ?? "").trim();

  return trimmed === "" ? null : trimmed;
}

/**
 * The threads of a list: pinned threads first, then by latest activity.
 *
 * @server
 */
export function listThreads(filter: ThreadFilter = {}): ThreadSummary[] {
  const pageSize = filter.pageSize ?? discussOptions().pageSize;
  const offset = (Math.max(1, filter.page ?? 1) - 1) * pageSize;

  return db.query<ThreadSummary>`
    select s.*
    from (${threadSummaries()}) s
    where
      (${filter.categoryId ?? null}::uuid is null or s.categoryId = ${filter.categoryId ?? null}::uuid)
      and (${filter.categoryIds ?? null}::uuid[] is null or s.categoryId = any(${filter.categoryIds ?? null}::uuid[]))
      and (${filter.includeRemoved === true}::boolean or s.removedAt is null)
    order by
      s.pinned desc,
      s.lastActivityAt desc,
      s.id desc
    limit ${pageSize}
    offset ${offset}
  `.all();
}

/**
 * How many threads a list has across its pages.
 *
 * @server
 */
export function countThreads(filter: ThreadFilter = {}): number {
  return db.query<{ total: number }>`
    select count(*)::int as total
    from communityDiscuss.threads t
    where
      (${filter.categoryId ?? null}::uuid is null or t.categoryId = ${filter.categoryId ?? null}::uuid)
      and (${filter.categoryIds ?? null}::uuid[] is null or t.categoryId = any(${filter.categoryIds ?? null}::uuid[]))
      and (${filter.includeRemoved === true}::boolean or t.removedAt is null)
  `.firstOrThrow().total;
}

/**
 * The thread with an id. Throws a NotFoundError when there is none.
 *
 * @server
 */
export function findThread(id: string): Thread {
  const found = db.query<Thread>`
    select ${threadColumns()}
    from communityDiscuss.threads t
    where t.id::text = ${id}
  `.first();

  if (!found) {
    throw new NotFoundError("No thread has that id.");
  }

  return found;
}

/**
 * The reply with an id. Throws a NotFoundError when there is none.
 *
 * @server
 */
export function findReply(id: string): Reply {
  const found = db.query<Reply>`
    select ${replyColumns()}
    from communityDiscuss.replies r
    where r.id::text = ${id}
  `.first();

  if (!found) {
    throw new NotFoundError("No reply has that id.");
  }

  return found;
}

/**
 * Every reply of a thread, removed ones included, the oldest first.
 *
 * @server
 */
export function listReplies(threadId: string): Reply[] {
  return db.query<Reply>`
    select ${replyColumns()}
    from communityDiscuss.replies r
    where r.threadId = ${threadId}
    order by
      r.createdAt,
      r.id
  `.all();
}

/**
 * Makes a person a follower of a thread. Following twice changes nothing.
 *
 * @server
 */
export function follow(threadId: string, userId: string): void {
  db.query`
    insert into communityDiscuss.subscriptions (
      threadId,
      userId
    ) values (
      ${threadId},
      ${userId}
    )
    on conflict (threadId, userId) do nothing
  `;
}

/** @server */
export function unfollow(threadId: string, userId: string): void {
  db.query`
    delete from communityDiscuss.subscriptions
    where
      threadId = ${threadId}
      and userId = ${userId}
  `;
}

/** @server */
export function isFollowing(threadId: string, userId: string): boolean {
  return !db.query`
    select 1
    from communityDiscuss.subscriptions s
    where
      s.threadId = ${threadId}
      and s.userId = ${userId}
  `.empty();
}

/**
 * The ids of the people who follow a thread, the earliest follower first.
 *
 * @server
 */
export function followers(threadId: string): string[] {
  const rows = db.query<{ userId: string }>`
    select s.userId
    from communityDiscuss.subscriptions s
    where s.threadId = ${threadId}
    order by
      s.createdAt,
      s.userId
  `.all();

  return rows.map((row) => row.userId);
}

/* Tells the app about each reference of a post it has not been told about.
   The app's references hook finds them in the text. A row of
   referenceNotices records each one told, so an edit that keeps a reference
   does not report it again. It runs inside the caller's transaction. */
function reportReferences(thread: Thread, replyId: string | null, body: string, byUserId: string): void {
  const hooks = discussHooks();

  if (!hooks.references || !hooks.onReferenced) {
    return;
  }

  const references = findReferences(body);

  for (const reference of references) {
    const noticed = db.query<{ id: string }>`
      insert into communityDiscuss.referenceNotices (
        threadId,
        replyId,
        token
      ) values (
        ${thread.id},
        ${replyId}::uuid,
        ${reference.token}
      )
      on conflict (threadId, replyId, token) do nothing
      returning id
    `;

    if (!noticed.empty()) {
      reportReferenced(reference, {
        threadId: thread.id,
        replyId,
        title: thread.title,
        byUserId,
      });
    }
  }
}

/**
 * Starts a thread, with no access check. An app calls it from a seed, a job
 * or an API route. The author follows the thread. The app's
 * `onThreadCreated` hook is called in the same transaction.
 *
 * @server
 */
export function recordThread(input: NewThread): Thread {
  return writeThread(input, null);
}

/** The id and the instant `sample` gives a thread it writes into the past. */
export interface ThreadStamp {
  id: string;
  at: Date;
}

/**
 * Does what recordThread does. With a stamp, the thread has the stamp's id
 * and was started at the stamp's instant, not now. Only `sample` passes one,
 * and the package's index does not export this function.
 *
 * @server
 */
export function writeThread(input: NewThread, stamp: ThreadStamp | null): Thread {
  const title = checkedTitle(input.title);
  const body = checkedBody(input.body, THREAD_BODY_LENGTH);
  const category = findCategory(input.categoryId);

  if (category.archivedAt !== null) {
    throw new ValidationError("An archived category takes no new thread.");
  }

  return db.tx(() => {
    const thread = db.query<Thread>`
      insert into communityDiscuss.threads as t (
        id,
        createdAt,
        lastActivityAt,
        categoryId,
        authorUserId,
        title,
        body
      ) values (
        coalesce(${stamp?.id ?? null}::uuid, uuidGenerateV7()),
        coalesce(${stamp?.at ?? null}::timestamptz, now()),
        coalesce(${stamp?.at ?? null}::timestamptz, now()),
        ${category.id},
        ${input.authorUserId},
        ${title},
        ${body}
      )
      returning ${threadColumns()}
    `.firstOrThrow();

    follow(thread.id, thread.authorUserId);
    reportReferences(thread, null, thread.body, thread.authorUserId);
    reportThreadCreated(thread);

    return thread;
  });
}

/**
 * Adds a reply to a thread, with no access check and whether or not the
 * thread is locked. An answer to a nested reply is placed under that reply's
 * parent, so replies nest one level. The thread's lastActivityAt is set to
 * the reply's instant in the same transaction, the author follows the
 * thread, and the app's `onReplied` hook is called with the other followers.
 *
 * @server
 */
export function recordReply(input: NewReply): Reply {
  return writeReply(input, null);
}

/**
 * Does what recordReply does. With an instant, the reply was written then,
 * not now. Only `sample` passes one, and the package's index does not export
 * this function.
 *
 * @server
 */
export function writeReply(input: NewReply, at: Date | null): Reply {
  const body = checkedBody(input.body, REPLY_BODY_LENGTH);

  return db.tx(() => {
    const thread = findThread(input.threadId);

    if (thread.removedAt !== null) {
      throw new ValidationError("This thread was removed.");
    }

    let parentReplyId: string | null = null;

    if (input.parentReplyId) {
      const parent = findReply(input.parentReplyId);

      if (parent.threadId !== thread.id) {
        throw new ValidationError("That reply is in another thread.");
      }

      parentReplyId = parent.parentReplyId ?? parent.id;
    }

    const reply = db.query<Reply>`
      insert into communityDiscuss.replies as r (
        createdAt,
        threadId,
        parentReplyId,
        authorUserId,
        body
      ) values (
        coalesce(${at}::timestamptz, now()),
        ${thread.id},
        ${parentReplyId}::uuid,
        ${input.authorUserId},
        ${body}
      )
      returning ${replyColumns()}
    `.firstOrThrow();

    // The lists sort by lastActivityAt, so it moves with the reply that
    // caused it, in the reply's own transaction.
    db.query`
      update communityDiscuss.threads
      set lastActivityAt = greatest(lastActivityAt, ${reply.createdAt}::timestamptz)
      where id = ${thread.id}
    `;

    const others = followers(thread.id).filter((userId) => userId !== reply.authorUserId);

    follow(thread.id, reply.authorUserId);
    reportReferences(thread, reply.id, reply.body, reply.authorUserId);

    reportReplied(reply, findThread(thread.id), others);

    return reply;
  });
}

/**
 * Changes a thread's title and body and sets its editedAt, with no access
 * check. byUserId is who made the change.
 *
 * @server
 */
export function updateThread(id: string, change: { title: string; body: string }, byUserId: string): Thread {
  const title = checkedTitle(change.title);
  const body = checkedBody(change.body, THREAD_BODY_LENGTH);

  return db.tx(() => {
    const stored = findThread(id);

    const thread = db.query<Thread>`
      update communityDiscuss.threads t
      set
        title = ${title},
        body = ${body},
        editedAt = now()
      where t.id = ${stored.id}
      returning ${threadColumns()}
    `.firstOrThrow();

    reportReferences(thread, null, thread.body, byUserId);

    return thread;
  });
}

/**
 * Changes a reply's body and sets its editedAt, with no access check.
 *
 * @server
 */
export function updateReply(id: string, body: string, byUserId: string): Reply {
  const checked = checkedBody(body, REPLY_BODY_LENGTH);

  return db.tx(() => {
    const stored = findReply(id);

    const reply = db.query<Reply>`
      update communityDiscuss.replies r
      set
        body = ${checked},
        editedAt = now()
      where r.id = ${stored.id}
      returning ${replyColumns()}
    `.firstOrThrow();

    reportReferences(findThread(reply.threadId), reply.id, reply.body, byUserId);

    return reply;
  });
}

/**
 * Moves a thread to another category, with no access check.
 *
 * @server
 */
export function moveThread(id: string, categoryId: string): Thread {
  const category = findCategory(categoryId);

  return db.query<Thread>`
    update communityDiscuss.threads t
    set categoryId = ${category.id}
    where t.id = ${findThread(id).id}
    returning ${threadColumns()}
  `.firstOrThrow();
}

/**
 * Pins a thread to the top of the lists, or with false takes it down.
 *
 * @server
 */
export function setPinned(id: string, pinned: boolean): Thread {
  return db.query<Thread>`
    update communityDiscuss.threads t
    set pinned = ${pinned}
    where t.id = ${findThread(id).id}
    returning ${threadColumns()}
  `.firstOrThrow();
}

/**
 * Locks a thread, so it takes no new replies, or with false opens it.
 *
 * @server
 */
export function setLocked(id: string, locked: boolean): Thread {
  return db.query<Thread>`
    update communityDiscuss.threads t
    set locked = ${locked}
    where t.id = ${findThread(id).id}
    returning ${threadColumns()}
  `.firstOrThrow();
}

/**
 * Removes a thread: the row stays with who removed it, when and why, and
 * the lists and the search leave it out. Removing a removed thread keeps
 * the first removal.
 *
 * @server
 */
export function removeThread(id: string, byUserId: string, reason: string | null = null): Thread {
  return db.query<Thread>`
    update communityDiscuss.threads t
    set
      removedAt = coalesce(t.removedAt, now()),
      removedByUserId = coalesce(t.removedByUserId, ${byUserId}::uuid),
      removedReason = case when t.removedAt is null then ${reasonOf(reason)}::text else t.removedReason end
    where t.id = ${findThread(id).id}
    returning ${threadColumns()}
  `.firstOrThrow();
}

/**
 * Puts a removed thread back.
 *
 * @server
 */
export function restoreThread(id: string): Thread {
  return db.query<Thread>`
    update communityDiscuss.threads t
    set
      removedAt = null,
      removedByUserId = null,
      removedReason = null
    where t.id = ${findThread(id).id}
    returning ${threadColumns()}
  `.firstOrThrow();
}

/**
 * Removes a reply: the row stays, so the replies under it keep their place,
 * and its text is no longer shown.
 *
 * @server
 */
export function removeReply(id: string, byUserId: string, reason: string | null = null): Reply {
  return db.query<Reply>`
    update communityDiscuss.replies r
    set
      removedAt = coalesce(r.removedAt, now()),
      removedByUserId = coalesce(r.removedByUserId, ${byUserId}::uuid),
      removedReason = case when r.removedAt is null then ${reasonOf(reason)}::text else r.removedReason end
    where r.id = ${findReply(id).id}
    returning ${replyColumns()}
  `.firstOrThrow();
}

/**
 * Puts a removed reply back.
 *
 * @server
 */
export function restoreReply(id: string): Reply {
  return db.query<Reply>`
    update communityDiscuss.replies r
    set
      removedAt = null,
      removedByUserId = null,
      removedReason = null
    where r.id = ${findReply(id).id}
    returning ${replyColumns()}
  `.firstOrThrow();
}
