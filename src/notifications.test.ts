import { test, assert, equal, db } from "@elements/app";
import { ReplyNotificationBody } from "./emails/reply-notification/template";
import { ReplyNotificationData } from "./models";
import { replyNotificationData } from "./notifications";
import { ADA, MOD, category, reply, setUp, thread } from "./test-data";
import { findThread, follow, setPinned } from "./threads";

test("notifications", () => {
  test("replyNotificationData names the author and the thread and links to the reply", () => {
    setUp(ADA, {}, { siteUrl: "https://example.test" });

    const started = thread(category().id, "Deploy fails");
    const answer = reply(started.id, "Check the logs first.");

    equal(replyNotificationData(answer, started), {
      subject: "New reply in Deploy fails",
      threadTitle: "Deploy fails",
      authorName: "Ben Ortiz",
      excerpt: "Check the logs first.",
      replyUrl: `https://example.test/d/threads/${started.id}#reply-${answer.id}`,
      threadUrl: `https://example.test/d/threads/${started.id}`,
    });
  });

  test("a long reply is cut to 600 characters, and an author the user hook does not know is Member", () => {
    setUp(ADA, { user: async () => null });

    const started = thread(category().id);
    const data = replyNotificationData(reply(started.id, "x".repeat(700)), started);

    equal(data.excerpt, `${"x".repeat(600)}...`);
    equal(data.authorName, "Member");
    equal(data.replyUrl.startsWith(`/d/threads/${started.id}#reply-`), true);
  });

  test("the onReplied hook has what an app needs to send each follower the email", () => {
    const sent: { to: string; data: ReplyNotificationData }[] = [];

    setUp(ADA, {
      onReplied: (added, about, followerUserIds) => {
        const data = replyNotificationData(added, about);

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
    assert(body.includes(sent[0].data.replyUrl), "the body links to the reply");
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
