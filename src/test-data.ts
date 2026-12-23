import { ForbiddenError, Request, Response, db } from "@elements/app";
import { recordCategory } from "./categories";
import { DiscussHooks, DiscussOptions, configure } from "./configure";
import { Category, DiscussAction, DiscussUser, Reply, Thread } from "./models";
import { recordReply, recordThread } from "./threads";

/* Invented people for the tests. The ids are fixed so a test can name them. */
export const ADA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

export const BEN = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

export const MOD = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

export const NO_ID = "00000000-0000-4000-8000-000000000000";

const USERS: Record<string, DiscussUser> = {
  [ADA]: { name: "Ada Park" },
  [BEN]: { name: "Ben Ortiz", avatarUrl: "/avatars/ben.png" },
  [MOD]: { name: "Mo Diaz", badge: "Staff" },
};

/* A response nothing reads. */
export const RESPONSE = {} as unknown as Response;

/** A request with route params and a query, as a load function reads it. */
export function request(params: Record<string, string> = {}, query: Record<string, string> = {}): Request {
  return { params, query } as unknown as Request;
}

/**
 * Configures the package as an app would: every action allowed, three
 * people known, and the person named signed in. `fns` replaces hooks.
 */
export function setUp(userId: string | null = ADA, fns: DiscussHooks = {}, opts: DiscussOptions = {}): void {
  configure({ path: "/d", signInPath: "/in", ...opts }, {
    authorize: () => {},
    currentUserId: () => userId,
    user: (id) => USERS[id] ?? null,
    ...fns,
  });
}

/**
 * Configures the package the way an app with members and moderators would:
 * anybody reads, a signed-in person posts, and only Mo moderates.
 */
export function community(userId: string | null, fns: DiscussHooks = {}): void {
  setUp(userId, {
    authorize: (action, about) => {
      if (action === DiscussAction.Read) {
        return;
      }

      if (about.userId === null) {
        throw new ForbiddenError("Sign in to take part.");
      }

      if (action === DiscussAction.Moderate && about.userId !== MOD) {
        throw new ForbiddenError("Moderators only.");
      }
    },
    ...fns,
  });
}

/** Configures the package with a hook that allows only the actions named. */
export function allowOnly(actions: DiscussAction[], userId: string | null = ADA): void {
  setUp(userId, {
    authorize: (action) => {
      if (!actions.includes(action)) {
        throw new ForbiddenError(`refused ${DiscussAction[action]}`);
      }
    },
  });
}

export function category(name: string = "General", position: number = 0): Category {
  return recordCategory({ name, position });
}

/** A thread by Ada in a category. */
export function thread(categoryId: string, title: string = "How do I deploy?", body: string = "I ran the command and nothing happened."): Thread {
  return recordThread({ categoryId, authorUserId: ADA, title, body });
}

/** A reply by Ben to a thread. */
export function reply(threadId: string, body: string = "Check the logs first.", parentReplyId: string | null = null): Reply {
  return recordReply({ threadId, authorUserId: BEN, body, parentReplyId });
}

/** Moves a thread's creation and latest activity into the past, so lists have an order. */
export function age(threadId: string, minutes: number): void {
  db.query`
    update communityDiscuss.threads
    set
      createdAt = now() - make_interval(mins => ${minutes}),
      lastActivityAt = now() - make_interval(mins => ${minutes})
    where id = ${threadId}
  `;
}

/* How many rows each table holds, so a refused write that still wrote is seen. */
export function counts(): unknown {
  return db.query`
    select
      (select count(*) from communityDiscuss.categories)::int as categories,
      (select count(*) from communityDiscuss.threads)::int as threads,
      (select count(*) from communityDiscuss.replies)::int as replies,
      (select count(*) from communityDiscuss.reactions)::int as reactions,
      (select count(*) from communityDiscuss.subscriptions)::int as subscriptions,
      (select count(*) from communityDiscuss.referenceNotices)::int as notices,
      (select count(*) from communityDiscuss.threads where removedAt is not null)::int as removedThreads,
      (select count(*) from communityDiscuss.replies where removedAt is not null)::int as removedReplies,
      (select count(*) from communityDiscuss.threads where pinned or locked)::int as flagged,
      (select count(*) from communityDiscuss.threads where editedAt is not null)::int as editedThreads,
      (select count(*) from communityDiscuss.replies where editedAt is not null)::int as editedReplies
  `.firstOrThrow();
}
