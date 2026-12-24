import { ForbiddenError, NotFoundError } from "@elements/app";
import {
  categoryRows,
  deleteCategory,
  findCategory,
  recordCategory,
  reorderCategories,
  setCategoryArchived,
} from "./categories";
import { sentId, sentIdOrNull } from "./checks";
import { allowed, authorize, authorizePoster, authorizeRead } from "./configure";
import { announceChange } from "./live";
import { Category, CategoryRow, CommunityDiscussAction, NewCategory, Post, ReactionKind, REACTION_KINDS, Reply, Thread } from "./models";
import { toggleReaction } from "./reactions";
import {
  findReply,
  findThread,
  follow,
  isFollowing,
  recordReply,
  recordThread,
  removeReply,
  removeThread,
  restoreReply,
  restoreThread,
  setLocked,
  setPinned,
  unfollow,
  updateReply,
  updateThread,
} from "./threads";
import { threadPosts } from "./views";

/* What a missing thread, reply and category answer. A row the person may
   not read answers with the same text, so the two cannot be told apart. */
const NO_THREAD = "No thread has that id.";

const NO_REPLY = "No reply has that id.";

const NO_CATEGORY = "No category has that id.";

/** A thread and its posts as the thread page shows them to one person. */
export interface ThreadState {
  id: string;
  title: string;
  categoryName: string;

  /** The category's slug, which the page gives to its `links.category`. */
  categorySlug: string;
  pinned: boolean;
  locked: boolean;
  removed: boolean;

  /** Whether the current person follows the thread. */
  following: boolean;

  /** The thread's own body. */
  post: Post;

  /** The top-level replies, the oldest first, each with the replies under it. */
  replies: Post[];
  replyCount: number;
}

/**
 * A thread as one person sees it. A removed thread is not found, except by
 * a moderator and by its author.
 *
 * @server
 */
export function threadState(thread: Thread, viewerUserId: string | null, canModerate: boolean): ThreadState {
  if (thread.removedAt !== null && !canModerate && thread.authorUserId !== viewerUserId) {
    throw new NotFoundError("No thread has that id.");
  }

  const category = findCategory(thread.categoryId);
  const posts = threadPosts(thread, viewerUserId, canModerate);

  return {
    id: thread.id,
    title: thread.title,
    categoryName: category.name,
    categorySlug: category.slug,
    pinned: thread.pinned,
    locked: thread.locked,
    removed: thread.removedAt !== null,
    following: viewerUserId !== null && isFollowing(thread.id, viewerUserId),
    post: posts.post,
    replies: posts.replies,
    replyCount: posts.replyCount,
  };
}

/* The thread as the current person sees it after a write, and a notice to
   every other open page of the thread. */
function changed(threadId: string, viewerUserId: string | null): ThreadState {
  announceChange(threadId);

  return threadState(findThread(threadId), viewerUserId, allowed(CommunityDiscussAction.Moderate, { operation: "moderate", threadId }));
}

/**
 * The thread as the current person sees it now. The thread page calls it
 * when it is told the thread changed.
 *
 * @rpc
 */
export function refreshThread(threadId: string): ThreadState {
  threadId = sentId(threadId, NO_THREAD);

  const userId = authorize(CommunityDiscussAction.Read, { operation: "refreshThread", threadId });
  const thread = readThread(threadId, "refreshThread");

  return threadState(thread, userId, allowed(CommunityDiscussAction.Moderate, { operation: "moderate", threadId }));
}

/* The stored thread a function is about, after the hook was asked for Read
   about it with its category. Every function that returns the thread calls
   it before it writes, so a person who may not read a thread is given
   nothing of it and writes nothing to it. */
function readThread(threadId: string, operation: string): Thread {
  const thread = findThread(threadId);

  // A thread of a category the hook refuses is not found, as an id no
  // thread has.
  authorizeRead({ operation, threadId: thread.id, categoryId: thread.categoryId }, NO_THREAD);

  return thread;
}

/* A thread that takes a reply, an edit, a reaction or a follower: one the
   person may read that is not removed. A removed thread is not found. */
function openThread(threadId: string, operation: string): Thread {
  const thread = readThread(threadId, operation);

  if (thread.removedAt !== null) {
    throw new NotFoundError(NO_THREAD);
  }

  return thread;
}

/* A reply that takes an edit, a reaction or an answer: one that is not
   removed, of a thread that is open. A removed reply is not found, and
   neither is a reply of a thread that is removed or that the person may
   not read: each is the error an id no reply has gives. */
function openReply(replyId: string, operation: string): Reply {
  const reply = findReply(replyId);
  const thread = findThread(reply.threadId);

  authorizeRead({ operation, threadId: thread.id, categoryId: thread.categoryId }, NO_REPLY);

  if (thread.removedAt !== null || reply.removedAt !== null) {
    throw new NotFoundError(NO_REPLY);
  }

  return reply;
}

/* Whether a refusal to start a thread in a category is to be answered as a
   category that is missing: the person may start threads, and the category
   has no row or is one the hook does not let them read. */
function isHiddenOrMissing(categoryId: string, about: { operation: string; title: string; body: string }): boolean {
  if (!allowed(CommunityDiscussAction.Post, about)) {
    return false;
  }

  const exists = categoryRows().some((row) => row.id === categoryId);

  return !exists || !allowed(CommunityDiscussAction.Read, { operation: about.operation, categoryId });
}

/**
 * Starts a thread as the current person and returns the thread's id. The
 * new thread page opens the thread with its `links.thread`.
 *
 * @rpc
 */
export function createThread(input: { categoryId: string; title: string; body: string }): string {
  const categoryId = sentId(input?.categoryId, NO_CATEGORY);
  const about = { operation: "createThread", title: input.title, body: input.body };
  let userId: string;

  try {
    userId = authorizePoster(CommunityDiscussAction.Post, { ...about, categoryId });
  } catch (err) {
    // A category the hook keeps from the person is not found, as an id no
    // category has.
    if (err instanceof ForbiddenError && isHiddenOrMissing(categoryId, about)) {
      throw new NotFoundError(NO_CATEGORY);
    }

    throw err;
  }

  // A missing category is not found before the title and body are checked,
  // as a category the hook refuses is.
  findCategory(categoryId);

  const thread = recordThread({
    categoryId,
    authorUserId: userId,
    title: input.title,
    body: input.body,
  });

  return thread.id;
}

/**
 * Replies to a thread as the current person. A locked thread takes replies
 * only from a moderator.
 *
 * @rpc
 */
export function postReply(input: { threadId: string; parentReplyId: string | null; body: string }): ThreadState {
  const threadId = sentId(input?.threadId, NO_THREAD);
  const parentReplyId = sentIdOrNull(input.parentReplyId, NO_REPLY);

  const userId = authorizePoster(CommunityDiscussAction.Post, {
    operation: "postReply",
    threadId,
    replyId: parentReplyId ?? undefined,
    body: input.body,
  });

  const thread = openThread(threadId, "postReply");

  // An answer to a reply is to a reply of this thread that is not removed.
  if (parentReplyId !== null) {
    if (openReply(parentReplyId, "postReply").threadId !== thread.id) {
      throw new NotFoundError("No reply has that id.");
    }
  }

  if (thread.locked && !allowed(CommunityDiscussAction.Moderate, { operation: "moderate", threadId: thread.id })) {
    throw new ForbiddenError("This thread is locked.");
  }

  recordReply({
    threadId: thread.id,
    parentReplyId,
    authorUserId: userId,
    body: input.body,
  });

  return changed(thread.id, userId);
}

/* Throws unless the current person wrote the post or is a moderator. */
function checkOwnOrModerator(authorUserId: string, userId: string, threadId: string): void {
  if (authorUserId !== userId && !allowed(CommunityDiscussAction.Moderate, { operation: "moderate", threadId })) {
    throw new ForbiddenError("Only its author or a moderator can change this post.");
  }
}

/**
 * Changes a thread's title and body. Its author and a moderator can.
 *
 * @rpc
 */
export function editThread(threadId: string, change: { title: string; body: string }): ThreadState {
  threadId = sentId(threadId, NO_THREAD);

  const userId = authorizePoster(CommunityDiscussAction.Post, {
    operation: "editThread",
    threadId,
    title: change.title,
    body: change.body,
  });

  const thread = openThread(threadId, "editThread");

  checkOwnOrModerator(thread.authorUserId, userId, thread.id);
  updateThread(thread.id, change, userId);

  return changed(thread.id, userId);
}

/**
 * Changes a reply's body. Its author and a moderator can.
 *
 * @rpc
 */
export function editReply(replyId: string, body: string): ThreadState {
  replyId = sentId(replyId, NO_REPLY);

  const userId = authorizePoster(CommunityDiscussAction.Post, { operation: "editReply", replyId, body });
  const reply = openReply(replyId, "editReply");

  checkOwnOrModerator(reply.authorUserId, userId, reply.threadId);
  updateReply(reply.id, body, userId);

  return changed(reply.threadId, userId);
}

/**
 * Removes a thread, or with a replyId one reply of it. The author of the
 * post and a moderator can. A moderator may give a reason.
 *
 * @rpc
 */
export function removePost(threadId: string, replyId: string | null, reason: string | null): ThreadState {
  threadId = sentId(threadId, NO_THREAD);
  replyId = sentIdOrNull(replyId, NO_REPLY);

  const userId = authorizePoster(CommunityDiscussAction.Post, { operation: "removePost", threadId, replyId: replyId ?? undefined });
  const thread = readThread(threadId, "removePost");

  if (replyId === null) {
    checkOwnOrModerator(thread.authorUserId, userId, thread.id);
    removeThread(thread.id, userId, reason);
  } else {
    const reply = findReply(replyId);

    if (reply.threadId !== thread.id) {
      throw new NotFoundError("No reply has that id.");
    }

    checkOwnOrModerator(reply.authorUserId, userId, thread.id);
    removeReply(reply.id, userId, reason);
  }

  return changed(thread.id, userId);
}

/**
 * Puts a removed thread, or a removed reply, back. A moderator can.
 *
 * @rpc
 */
export function restorePost(threadId: string, replyId: string | null): ThreadState {
  threadId = sentId(threadId, NO_THREAD);
  replyId = sentIdOrNull(replyId, NO_REPLY);

  const userId = authorizePoster(CommunityDiscussAction.Moderate, { operation: "restorePost", threadId, replyId: replyId ?? undefined });
  const thread = readThread(threadId, "restorePost");

  if (replyId === null) {
    restoreThread(thread.id);
  } else {
    const reply = findReply(replyId);

    if (reply.threadId !== thread.id) {
      throw new NotFoundError("No reply has that id.");
    }

    restoreReply(reply.id);
  }

  return changed(thread.id, userId);
}

/**
 * Pins a thread to the top of the lists, or takes it down. A moderator can.
 *
 * @rpc
 */
export function pinThread(threadId: string, pinned: boolean): ThreadState {
  threadId = sentId(threadId, NO_THREAD);

  const userId = authorizePoster(CommunityDiscussAction.Moderate, { operation: "pinThread", threadId });

  readThread(threadId, "pinThread");
  setPinned(threadId, pinned);

  return changed(threadId, userId);
}

/**
 * Locks a thread, so it takes no new replies, or opens it. A moderator can.
 *
 * @rpc
 */
export function lockThread(threadId: string, locked: boolean): ThreadState {
  threadId = sentId(threadId, NO_THREAD);

  const userId = authorizePoster(CommunityDiscussAction.Moderate, { operation: "lockThread", threadId });

  readThread(threadId, "lockThread");
  setLocked(threadId, locked);

  return changed(threadId, userId);
}

/**
 * Adds the current person's reaction to a thread or a reply, or takes it
 * away when it is already there.
 *
 * @rpc
 */
export function react(threadId: string, replyId: string | null, kind: ReactionKind): ThreadState {
  threadId = sentId(threadId, NO_THREAD);
  replyId = sentIdOrNull(replyId, NO_REPLY);

  const userId = authorizePoster(CommunityDiscussAction.Post, { operation: "react", threadId, replyId: replyId ?? undefined });

  if (!REACTION_KINDS.includes(kind)) {
    throw new NotFoundError("No reaction has that name.");
  }

  // A reaction is to a thread, or to a reply of it, that is not removed.
  if (replyId === null) {
    openThread(threadId, "react");
  } else if (openReply(replyId, "react").threadId !== threadId) {
    throw new NotFoundError("No reply has that id.");
  }

  toggleReaction(threadId, replyId, userId, kind);

  return changed(threadId, userId);
}

/**
 * Makes the current person a follower of a thread, or with false stops it.
 * Returns whether the person follows it now.
 *
 * @rpc
 */
export function followThread(threadId: string, following: boolean): boolean {
  threadId = sentId(threadId, NO_THREAD);

  const userId = authorizePoster(CommunityDiscussAction.Post, { operation: "followThread", threadId });

  // A person follows a thread that is not removed, and stops following any
  // thread they may read.
  if (following === true) {
    follow(openThread(threadId, "followThread").id, userId);
  } else {
    unfollow(readThread(threadId, "followThread").id, userId);
  }

  return following === true;
}

/**
 * Adds a category, or with an id changes it. A moderator can.
 *
 * @rpc
 */
export function saveCategory(input: NewCategory): Category {
  if (input?.id !== undefined) {
    sentId(input.id, NO_CATEGORY);
  }

  authorizePoster(CommunityDiscussAction.Moderate, { operation: "saveCategory", categoryId: input.id });

  return recordCategory(input);
}

/**
 * Deletes a category that has no threads. A moderator can.
 *
 * @rpc
 */
export function removeCategory(categoryId: string): void {
  categoryId = sentId(categoryId, NO_CATEGORY);

  authorizePoster(CommunityDiscussAction.Moderate, { operation: "removeCategory", categoryId });
  deleteCategory(categoryId);
}

/**
 * Every category, archived ones included, as the categories page lists
 * them. The page calls it after it saves a category. A moderator can.
 *
 * @rpc
 */
export function refreshCategories(): CategoryRow[] {
  authorizePoster(CommunityDiscussAction.Moderate, { operation: "refreshCategories" });

  return categoryRows();
}

/**
 * Archives a category, or with false puts it back in use, and returns
 * every category. A moderator can.
 *
 * @rpc
 */
export function archiveCategory(categoryId: string, archived: boolean): CategoryRow[] {
  categoryId = sentId(categoryId, NO_CATEGORY);

  authorizePoster(CommunityDiscussAction.Moderate, { operation: "archiveCategory", categoryId });
  setCategoryArchived(categoryId, archived);

  return categoryRows();
}

/**
 * Moves a category one place earlier in the list with -1, or one place
 * later with 1, and returns every category in the new order. A category at
 * the end of the list stays where it is. A moderator can.
 *
 * @rpc
 */
export function moveCategory(categoryId: string, by: -1 | 1): CategoryRow[] {
  categoryId = sentId(categoryId, NO_CATEGORY);

  authorizePoster(CommunityDiscussAction.Moderate, { operation: "moveCategory", categoryId });

  const ids = categoryRows().map((row) => row.id);
  const from = ids.indexOf(findCategory(categoryId).id);
  const to = from + (by === -1 ? -1 : 1);

  if (to >= 0 && to < ids.length) {
    const moved = ids[from];

    ids[from] = ids[to];
    ids[to] = moved;
    reorderCategories(ids);
  }

  return categoryRows();
}
