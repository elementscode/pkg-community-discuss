import { userOf } from "./configure";
import { Reply, ReplyNotificationData, Thread } from "./models";
import { threadUrl } from "./threads";

/* The most characters of a reply an email quotes. */
const EXCERPT_LENGTH = 600;

/* The start of a reply's text, cut at EXCERPT_LENGTH characters. */
function excerptOf(body: string): string {
  if (body.length <= EXCERPT_LENGTH) {
    return body;
  }

  return `${body.slice(0, EXCERPT_LENGTH).trimEnd()}...`;
}

/**
 * What the `ReplyNotificationBody` email template shows for one reply: who
 * wrote it, the thread's title, the start of the reply and the URLs of the
 * reply and of the thread. The author's name comes from the app's `user`
 * hook. An app calls it in its `onReplied` hook and sends one email to each
 * follower.
 *
 * @server
 */
export function replyNotificationData(reply: Reply, thread: Thread): ReplyNotificationData {
  const author = userOf(reply.authorUserId);

  return {
    subject: `New reply in ${thread.title}`,
    threadTitle: thread.title,
    authorName: author?.name?.trim() || "Member",
    excerpt: excerptOf(reply.body),
    replyUrl: threadUrl(thread.id, reply.id),
    threadUrl: threadUrl(thread.id),
  };
}
