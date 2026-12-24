import { listCategories } from "./categories";
import { allowed, findReferences, userOf } from "./configure";
import { CategoryWithCounts, CommunityDiscussAction, Paging, Person, Post, Reference, Reply, Thread, ThreadListItem, ThreadSummary, ago, linkReferences, safeReferenceUrl } from "./models";
import { reactionCounts } from "./reactions";
import { listReplies } from "./threads";

/* What the pages are given: rows turned into what a template shows. A
   person's name comes from the app's user hook, a time is written as text,
   and the references of a body are resolved through the app's references
   hook. None of it is stored. */

/**
 * The categories the app's `authorize` hook lets the current person read,
 * archived ones included. The hook is asked for Read about each category by
 * its id, so an app that keeps a category for some of its people answers
 * here, and a list, a search and a count hold only the threads of these.
 *
 * @server
 */
export function readableCategories(operation: string): CategoryWithCounts[] {
  const readable: CategoryWithCounts[] = [];

  for (const category of listCategories(true)) {
    if (allowed(CommunityDiscussAction.Read, { operation, categoryId: category.id })) {
      readable.push(category);
    }
  }

  return readable;
}

/**
 * How each person is shown, from the app's `user` hook, which is called
 * once for each id. An id the hook does not know is shown as "Member". An
 * avatar is kept only when its address is a path of this site or an http or
 * https URL.
 *
 * @server
 */
export function people(userIds: (string | null)[]): Map<string, Person> {
  const found = new Map<string, Person>();

  for (const userId of userIds) {
    if (userId === null || found.has(userId)) {
      continue;
    }

    const user = userOf(userId);

    found.set(userId, {
      userId,
      name: user?.name?.trim() || "Member",
      avatarUrl: user?.avatarUrl && safeReferenceUrl(user.avatarUrl) ? user.avatarUrl : null,
      badge: user?.badge ?? null,
    });
  }

  return found;
}

/**
 * Threads as the rows of a list.
 *
 * @server
 */
export function threadListItems(summaries: ThreadSummary[]): ThreadListItem[] {
  const now = new Date();
  const ids: (string | null)[] = [];

  for (const summary of summaries) {
    ids.push(summary.authorUserId, summary.lastReplyUserId);
  }

  const known = people(ids);

  return summaries.map((summary) => {
    return {
      id: summary.id,
      title: summary.title,
      categoryName: summary.categoryName,
      categorySlug: summary.categorySlug,
      author: known.get(summary.authorUserId)!,
      ago: ago(summary.createdAt, now),
      pinned: summary.pinned,
      locked: summary.locked,
      removed: summary.removedAt !== null,
      replyCount: summary.replyCount,
      lastPoster: summary.lastReplyUserId === null ? null : known.get(summary.lastReplyUserId)!,
      lastAgo: ago(summary.lastActivityAt, now),
    };
  });
}

/**
 * The references of a body, from the app's `references` hook. With no hook
 * there are none. The hook answers for the current person, so a reference
 * that person may not see is not returned and its token stays plain text.
 *
 * @server
 */
export function referencesOf(body: string): Reference[] {
  const found = findReferences(body);

  // A reference is shown as a link, so one whose address could run script
  // is dropped here and its token stays plain text.
  return found.filter((reference) => safeReferenceUrl(reference.url));
}

/** A thread's body and its replies as the thread page shows them. */
export interface ThreadPosts {
  /** The thread's own body. */
  post: Post;

  /** The top-level replies, the oldest first, each with the replies under it. */
  replies: Post[];

  /** How many replies are shown that are not removed. */
  replyCount: number;
}

/**
 * The posts of a thread for one viewer. A removed post is sent with no
 * text. A removed reply with nothing under it is left out, except for a
 * moderator, who can put it back.
 *
 * @server
 */
export function threadPosts(thread: Thread, viewerUserId: string | null, canModerate: boolean): ThreadPosts {
  const rows = listReplies(thread.id);
  const reactions = reactionCounts(thread.id, viewerUserId);
  const now = new Date();
  const ids: (string | null)[] = [thread.authorUserId];

  for (const row of rows) {
    ids.push(row.authorUserId);
  }

  const known = people(ids);

  const post: Post = {
    id: thread.id,
    threadId: thread.id,
    replyId: null,
    author: known.get(thread.authorUserId)!,
    body: thread.removedAt === null ? thread.body : null,
    markdown: null,
    references: [],
    createdAt: thread.createdAt,
    ago: ago(thread.createdAt, now),
    edited: thread.editedAt !== null,
    removed: thread.removedAt !== null,
    removedReason: thread.removedReason,
    reactions: reactions.get("") ?? [],
    mine: viewerUserId !== null && viewerUserId === thread.authorUserId,
    replies: [],
  };

  if (post.body !== null) {
    post.references = referencesOf(post.body);
    post.markdown = linkReferences(post.body, post.references);
  }

  const posts = new Map<string, Post>();
  const top: Post[] = [];

  for (const row of rows) {
    const reply = replyPost(row, known.get(row.authorUserId)!, viewerUserId, now);

    reply.reactions = reactions.get(row.id) ?? [];
    posts.set(row.id, reply);

    if (row.parentReplyId === null) {
      top.push(reply);
    } else {
      posts.get(row.parentReplyId)?.replies.push(reply);
    }
  }

  const shown: Post[] = [];
  let replyCount = 0;

  for (const reply of top) {
    if (!canModerate) {
      reply.replies = reply.replies.filter((nested) => !nested.removed);
    }

    if (reply.removed && reply.replies.length === 0 && !canModerate) {
      continue;
    }

    shown.push(reply);
    replyCount += reply.removed ? 0 : 1;
    replyCount += reply.replies.filter((nested) => !nested.removed).length;
  }

  return { post, replies: shown, replyCount };
}

/**
 * One reply as the thread page shows it, with no reactions and nothing
 * under it.
 *
 * @server
 */
export function replyPost(row: Reply, author: Person, viewerUserId: string | null, now: Date = new Date()): Post {
  const removed = row.removedAt !== null;
  const references = removed ? [] : referencesOf(row.body);

  return {
    id: row.id,
    threadId: row.threadId,
    replyId: row.id,
    author,
    body: removed ? null : row.body,
    markdown: removed ? null : linkReferences(row.body, references),
    references,
    createdAt: row.createdAt,
    ago: ago(row.createdAt, now),
    edited: row.editedAt !== null,
    removed,
    removedReason: row.removedReason,
    reactions: [],
    mine: viewerUserId !== null && viewerUserId === row.authorUserId,
    replies: [],
  };
}

/** The pages of a list. A page past the last one is the last one. */
export function paging(page: number, total: number, pageSize: number): Paging {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));

  return {
    page: Math.min(Math.max(1, page), pageCount),
    pageCount,
    total,
  };
}

/** The page number of a request's query, from 1. */
export function pageOf(value: unknown): number {
  const page = parseInt(String(value ?? "1"), 10);

  return Number.isFinite(page) && page > 0 ? page : 1;
}
