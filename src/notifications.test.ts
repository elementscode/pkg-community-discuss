import { test, assert, equal, db } from "@elements/app";
import { ReplyNotificationBody } from "./emails/reply-notification/template";
import { Reply, ReplyNotificationData, ReplyNotificationUrls, Thread, replyFragment } from "./models";
import { replyNotificationData } from "./notifications";
import { ADA, LINKS, MOD, addresses, category, reply, setUp, thread } from "./test-data";
import { findThread, follow, setPinned } from "./threads";

/* The two URLs as an app builds them: its own address, its route of the
   thread page, and the reply's place on that page. */
function urlsOf(about: Thread, added: Reply): ReplyNotificationUrls {
  const threadUrl = `https://example.test${LINKS.thread(about.id)}`;

  return { replyUrl: `${threadUrl}${replyFragment(added.id)}`, threadUrl };
}

test("notifications", () => {
  test("replyNotificationData names the author and the thread and links to the reply", () => {
    setUp(ADA);

    const started = thread(category().id, "Deploy fails");
    const answer = reply(started.id, "Check the logs first.");

    equal(replyNotificationData(answer, started, urlsOf(started, answer)), {
      subject: "New reply in Deploy fails",
      threadTitle: "Deploy fails",
      authorName: "Ben Ortiz",
      excerpt: "Check the logs first.",
      replyUrl: `https://example.test/x/thr-${started.id}#reply-${answer.id}`,
      threadUrl: `https://example.test/x/thr-${started.id}`,
    });
  });

  test("a long reply is cut to 600 characters, and an author the user hook does not know is Member", () => {
    setUp(ADA, { user: async () => null });

    const started = thread(category().id);
    const long = reply(started.id, "x".repeat(700));
    const data = replyNotificationData(long, started, urlsOf(started, long));

    equal(data.excerpt, `${"x".repeat(600)}...`);
    equal(data.authorName, "Member");
  });

  test("the author's name in the email is cut to 100 characters", () => {
    setUp(ADA, { user: async () => ({ name: `  ${"n".repeat(500)}  ` }) });

    const started = thread(category().id);
    const answer = reply(started.id);
    const data = replyNotificationData(answer, started, urlsOf(started, answer));

    equal(data.authorName, "n".repeat(100));
  });

  test("the onReplied hook has what an app needs to send each follower the email", () => {
    const sent: { to: string; data: ReplyNotificationData }[] = [];

    setUp(ADA, {
      onReplied: (added, about, followerUserIds) => {
        const data = replyNotificationData(added, about, urlsOf(about, added));

        for (const userId of followerUserIds) {
          sent.push({ to: userId, data });
        }
      },
    });

    const started = thread(category().id, "Theme colors");

    follow(started.id, MOD);
    reply(started.id, "Pick one accent.");

    equal(sent.map((each) => each.to), [ADA, MOD]);
    equal(sent[0].data.subject, "New reply in Theme colors");

    // The runtime leaves comment markers between pieces of text.
    const body = new ReplyNotificationBody({ data: sent[0].data }).toHtml().replace(/<!--[\s\S]*?-->/g, "");

    assert(body.includes("Ben Ortiz replied to Theme colors"), "the body says who replied to which thread");
    assert(body.includes("Pick one accent."), "the body quotes the reply");
    equal(addresses(body), [sent[0].data.replyUrl, sent[0].data.threadUrl], "the body's two links are the URLs the app passed");
    assert(!body.includes("<html"), "the body has no html element");
  });

  test("a row's updatedAt moves when the row is updated", () => {
    setUp();

    const started = thread(category().id);

    db.query`
      update communityDiscuss.threads
      set updatedAt = now() - interval '1 hour'
      where id = ${started.id}
    `;

    setPinned(started.id, true);

    const row = db.query<{ fresh: boolean }>`
      select updatedAt > now() - interval '1 minute' as fresh
      from communityDiscuss.threads
      where id = ${started.id}
    `.firstOrThrow();

    equal(row.fresh, true);
    equal(findThread(started.id).pinned, true);
  });
});
