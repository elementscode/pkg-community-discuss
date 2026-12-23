import { Channel } from "@elements/app";

/** What is sent when a thread changes: only its id. A page reads the thread again. */
export interface ThreadChange {
  threadId: string;
}

/**
 * Notified when a thread gets a reply or one of its posts changes. The
 * thread page listens to it for its own thread and reads the posts again,
 * so a reply appears for everyone who has the thread open.
 */
export const threadChanges = new Channel<ThreadChange>("communityDiscussThreadChanges");

/**
 * Tells every open page of a thread that it changed.
 *
 * @server
 */
export function announceChange(threadId: string): void {
  threadChanges.notify({ threadId });
}
