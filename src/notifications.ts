import { userOf } from "./configure";
import { Reply, ReplyNotificationData, ReplyNotificationUrls, Thread } from "./models";

/* The most characters of a reply an email quotes. */
const EXCERPT_LENGTH = 600;

/* The most characters of the author's name an email shows. The name is
   another person's text in a follower's inbox, so it is cut as the reply is. */
const NAME_LENGTH = 100;

/* The start of a reply's text, cut at EXCERPT_LENGTH characters. */
function excerptOf(body: string): string {
  if (body.length <= EXCERPT_LENGTH) {
    return body;
  }

  return `${body.slice(0, EXCERPT_LENGTH).trimEnd()}...`;
}

/**
 * What the `ReplyNotificationBody` email template shows for one reply: who
 * wrote it, the thread's title, the start of the reply and the two URLs
 * the email links to. The app builds both URLs and passes them as `urls`,
 * because only the app knows its address and the route of its thread page.
 * The author's name comes from the app's `user` hook. An app calls it in
 * its `onReplied` hook and sends one email to each follower.
 *
 * @server
 */
export function replyNotificationData(
  reply: Reply,
  thread: Thread,
  urls: ReplyNotificationUrls,
): ReplyNotificationData {
  const author = userOf(reply.authorUserId);

  return {
    subject: `New reply in ${thread.title}`,
    threadTitle: thread.title,
    authorName: author?.name?.trim().slice(0, NAME_LENGTH) || "Member",
    excerpt: excerptOf(reply.body),
    replyUrl: urls.replyUrl,
    threadUrl: urls.threadUrl,
  };
}
