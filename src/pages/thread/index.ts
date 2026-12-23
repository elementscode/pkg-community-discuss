import { Listener, Request, Response } from "@elements/app";
import { allowed, authorize, discussOptions } from "../../configure";
import { ThreadChange, threadChanges } from "../../live";
import { CommunityDiscussAction, Person } from "../../models";
import { ThreadState, threadState } from "../../rpc";
import { findThread } from "../../threads";
import { people } from "../../views";

/** What the page of one thread shows. */
export interface ThreadData {
  title: string;
  path: string;
  thread: ThreadState;

  /** The current person, or null for a visitor who is not signed in. */
  viewer: Person | null;

  /** Whether the current person may reply, react and follow. */
  canPost: boolean;
  canModerate: boolean;
  signInHref: string;

  /**
   * Receives a notice when this thread changes, so the page reads the posts
   * again and a reply appears without a reload.
   */
  changes: Listener<ThreadChange>;
}

/**
 * Loads the page of the thread whose id is `req.params.id`. An app routes
 * it at `<path>/threads/:id`. It throws a NotFoundError when no thread has
 * the id, and for a removed thread unless the person is a moderator or its
 * author.
 *
 * @server
 */
export default function load(req: Request, res: Response): ThreadData {
  const id = String(req.params?.id ?? "");
  const userId = authorize(CommunityDiscussAction.Read, { operation: "thread page", threadId: id });
  const options = discussOptions();

  // Listening starts before the posts are read, so a reply added between
  // the two is either in the posts or announced to the page.
  const changes = threadChanges.listen({ filter: (change) => change.threadId === id });
  const thread = findThread(id);
  const canModerate = allowed(CommunityDiscussAction.Moderate, { operation: "moderate", threadId: thread.id });

  return {
    title: thread.title,
    path: options.path,
    thread: threadState(thread, userId, canModerate),
    viewer: userId === null ? null : people([userId]).get(userId)!,
    canPost: userId !== null && allowed(CommunityDiscussAction.Post, { operation: "postReply", threadId: thread.id }),
    canModerate,
    signInHref: `${options.signInPath}?next=${encodeURIComponent(`${options.path}/threads/${thread.id}`)}`,
    changes,
  };
}
