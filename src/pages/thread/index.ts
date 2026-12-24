import { Listener, Request, Response } from "@elements/app";
import { sentId } from "../../checks";
import { allowed, authorize, authorizeRead } from "../../configure";
import { ThreadChange, threadChanges } from "../../live";
import { CommunityDiscussAction, Person } from "../../models";
import { ThreadState, threadState } from "../../rpc";
import { findThread } from "../../threads";
import { people } from "../../views";

/** What the page of one thread shows. */
export interface ThreadData {
  title: string;
  thread: ThreadState;

  /** The current person, or null for a visitor who is not signed in. */
  viewer: Person | null;

  /** Whether the current person may reply, react and follow. */
  canPost: boolean;
  canModerate: boolean;

  /**
   * Receives a notice when this thread changes, so the page reads the posts
   * again and a reply appears without a reload.
   */
  changes: Listener<ThreadChange>;
}

/** The links of the page of one thread. The app's page passes them to `<Thread>`. */
export interface ThreadLinks {
  /** The discussions page, for the link back. */
  discussions: string;

  /**
   * The page of the category with a slug, for the thread's category. null
   * when the app has no category page, and the category's name is then text
   * with no link.
   */
  category: ((slug: string) => string) | null;

  /**
   * The app's sign-in page, offered to a visitor who is not signed in. null
   * when the app has no sign-in page, and the page then shows "Sign in" as
   * text.
   */
  signIn: string | null;
}

/**
 * Loads the page of the thread whose id is `req.params.id`. It throws a
 * NotFoundError when no thread has the id, and for a removed thread unless
 * the person is a moderator or its author.
 *
 * @server
 */
export default function load(req: Request, res: Response): ThreadData {
  // The route's text is checked once, before the hook is asked. Text that
  // is not an id is answered as an id no thread has.
  const id = sentId(req.params?.id, "No thread has that id.");
  const userId = authorize(CommunityDiscussAction.Read, { operation: "thread page", threadId: id });

  // Listening starts before the posts are read, so a reply added between
  // the two is either in the posts or announced to the page.
  const changes = threadChanges.listen({ filter: (change) => change.threadId === id });
  const thread = findThread(id);

  // The hook is asked again about the thread's category, by its id. A
  // thread of a category it refuses is not found, as an id no thread has.
  authorizeRead({ operation: "thread page", threadId: thread.id, categoryId: thread.categoryId }, "No thread has that id.");

  const canModerate = allowed(CommunityDiscussAction.Moderate, { operation: "moderate", threadId: thread.id });

  return {
    title: thread.title,
    thread: threadState(thread, userId, canModerate),
    viewer: userId === null ? null : people([userId]).get(userId)!,
    canPost: userId !== null && allowed(CommunityDiscussAction.Post, { operation: "postReply", threadId: thread.id }),
    canModerate,
    changes,
  };
}
