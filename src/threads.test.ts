import { NotFoundError, ValidationError, test, assert, equal, throws, db } from "@elements/app";
import { Reply, Thread } from "./models";
import {
  countThreads,
  findReply,
  findThread,
  follow,
  followers,
  isFollowing,
  listReplies,
  listThreads,
  moveThread,
  recordReply,
  recordThread,
  removeReply,
  removeThread,
  restoreReply,
  restoreThread,
  setLocked,
  setPinned,
  threadUrl,
  unfollow,
  updateReply,
  updateThread,
} from "./threads";
import { ADA, BEN, MOD, NO_ID, age, category, counts, reply, setUp, thread } from "./test-data";

test("threads", () => {
  test("recordThread adds a thread its author follows", () => {
    setUp();

    const general = category();
    const added = recordThread({ categoryId: general.id, authorUserId: ADA, title: "  Hello  ", body: "  First post.  " });

    equal(added.title, "Hello");
    equal(added.body, "First post.");
    equal(added.categoryId, general.id);
    equal(added.authorUserId, ADA);
    equal(added.pinned, false);
    equal(added.locked, false);
    equal(added.editedAt, null);
    equal(added.removedAt, null);
    equal(added.lastActivityAt, added.createdAt);
    equal(findThread(added.id), added);
    equal(followers(added.id), [ADA]);
  });

  test("recordThread refuses a blank title, a long title, a blank body and a category that does not exist", () => {
    setUp();

    const general = category();
    const base = { categoryId: general.id, authorUserId: ADA, title: "Hello", body: "Text" };

    assert(throws(() => recordThread({ ...base, title: "  " })) instanceof ValidationError);
    assert(throws(() => recordThread({ ...base, title: "x".repeat(301) })) instanceof ValidationError);
    assert(throws(() => recordThread({ ...base, body: " \n " })) instanceof ValidationError);
    assert(throws(() => recordThread({ ...base, body: "x".repeat(100001) })) instanceof ValidationError);
    assert(throws(() => recordThread({ ...base, categoryId: NO_ID })) instanceof NotFoundError);
    equal(countThreads(), 0);
  });

  test("the onThreadCreated hook is given the thread, and its throw rolls the thread back", () => {
    const seen: Thread[] = [];

    setUp(ADA, { onThreadCreated: (added) => { seen.push(added); } });

    const general = category();
    const added = thread(general.id);

    equal(seen.map((each) => each.id), [added.id]);

    setUp(ADA, { onThreadCreated: async () => { throw new Error("mail is down"); } });

    const before = counts();
    const err = throws(() => thread(general.id, "Second"));

    equal(err.message, "mail is down");
    equal(counts(), before);
  });

  test("recordReply adds a reply and moves the thread's lastActivityAt to it", () => {
    setUp();

    const started = thread(category().id);

    age(started.id, 90);

    const added = reply(started.id, "  Check the logs.  ");
    const after = findThread(started.id);

    equal(added.body, "Check the logs.");
    equal(added.threadId, started.id);
    equal(added.parentReplyId, null);
    equal(added.authorUserId, BEN);
    equal(after.lastActivityAt, added.createdAt);
    assert(after.lastActivityAt > after.createdAt, "the activity is later than the thread");
    equal(findReply(added.id), added);
    equal(listReplies(started.id).map((each) => each.id), [added.id]);
  });

  test("a reply to a nested reply is placed under the top-level reply", () => {
    setUp();

    const started = thread(category().id);
    const top = reply(started.id, "Top");
    const nested = reply(started.id, "Nested", top.id);
    const deeper = reply(started.id, "Deeper", nested.id);

    equal(nested.parentReplyId, top.id);
    equal(deeper.parentReplyId, top.id);
  });

  test("recordReply refuses a blank body, a parent in another thread, a removed thread and a thread that does not exist", () => {
    setUp();

    const general = category();
    const first = thread(general.id, "First");
    const second = thread(general.id, "Second");
    const elsewhere = reply(second.id);
    const gone = thread(general.id, "Gone");

    removeThread(gone.id, MOD);

    assert(throws(() => reply(first.id, "  ")) instanceof ValidationError);
    assert(throws(() => reply(first.id, "x".repeat(50001))) instanceof ValidationError);
    assert(throws(() => reply(first.id, "Hi", elsewhere.id)) instanceof ValidationError);
    assert(throws(() => reply(first.id, "Hi", NO_ID)) instanceof NotFoundError);
    assert(throws(() => reply(gone.id, "Hi")) instanceof ValidationError);
    assert(throws(() => reply(NO_ID, "Hi")) instanceof NotFoundError);
    equal(listReplies(first.id), []);
  });

  test("the replier follows the thread, and onReplied is given the other followers", () => {
    const told: { reply: Reply; thread: Thread; followers: string[] }[] = [];

    setUp(ADA, { onReplied: (added, about, others) => { told.push({ reply: added, thread: about, followers: others }); } });

    const started = thread(category().id);

    follow(started.id, MOD);

    const first = reply(started.id, "From Ben");
    const second = recordReply({ threadId: started.id, authorUserId: ADA, body: "From Ada" });

    equal(told.map((each) => each.reply.id), [first.id, second.id]);
    equal(told[0].followers, [ADA, MOD]);
    equal([...told[1].followers].sort(), [BEN, MOD]);
    equal(told[0].thread.id, started.id);
    equal(told[0].thread.lastActivityAt, first.createdAt);
    equal(followers(started.id).sort(), [ADA, BEN, MOD]);
  });

  test("a throw from an async onReplied hook rolls the reply and the activity back", () => {
    setUp(ADA, { onReplied: async () => { throw new Error("mail is down"); } });

    const started = thread(category().id);

    age(started.id, 30);

    const activity = findThread(started.id).lastActivityAt;
    const before = counts();
    const err = throws(() => reply(started.id));

    equal(err.message, "mail is down");
    equal(counts(), before);
    equal(findThread(started.id).lastActivityAt, activity);
  });

  test("updateThread and updateReply change the text and set editedAt", () => {
    setUp();

    const started = thread(category().id);
    const answer = reply(started.id);
    const changedThread = updateThread(started.id, { title: " New title ", body: " New body " }, ADA);
    const changedReply = updateReply(answer.id, " New answer ", BEN);

    equal(changedThread.title, "New title");
    equal(changedThread.body, "New body");
    assert(changedThread.editedAt instanceof Date, "the thread has an editedAt");
    equal(changedReply.body, "New answer");
    assert(changedReply.editedAt instanceof Date, "the reply has an editedAt");
    assert(throws(() => updateThread(started.id, { title: "", body: "x" }, ADA)) instanceof ValidationError);
    assert(throws(() => updateReply(answer.id, " ", BEN)) instanceof ValidationError);
    assert(throws(() => updateThread(NO_ID, { title: "a", body: "b" }, ADA)) instanceof NotFoundError);
    assert(throws(() => updateReply(NO_ID, "b", ADA)) instanceof NotFoundError);
  });

  test("moveThread, setPinned and setLocked change one thread", () => {
    setUp();

    const general = category();
    const help = category("Help");
    const started = thread(general.id);

    equal(moveThread(started.id, help.id).categoryId, help.id);
    equal(setPinned(started.id, true).pinned, true);
    equal(setPinned(started.id, false).pinned, false);
    equal(setLocked(started.id, true).locked, true);
    equal(setLocked(started.id, false).locked, false);
    assert(throws(() => moveThread(started.id, NO_ID)) instanceof NotFoundError);
    assert(throws(() => setPinned(NO_ID, true)) instanceof NotFoundError);
    assert(throws(() => setLocked(NO_ID, true)) instanceof NotFoundError);
  });

  test("removeThread keeps the row with who removed it and why, and restoreThread clears it", () => {
    setUp();

    const started = thread(category().id);
    const removed = removeThread(started.id, MOD, " Spam ");

    assert(removed.removedAt instanceof Date, "the thread has a removedAt");
    equal(removed.removedByUserId, MOD);
    equal(removed.removedReason, "Spam");
    equal(removed.body, started.body);

    const again = removeThread(started.id, ADA, "Other");

    equal(again.removedByUserId, MOD);
    equal(again.removedReason, "Spam");
    equal(again.removedAt, removed.removedAt);

    const restored = restoreThread(started.id);

    equal(restored.removedAt, null);
    equal(restored.removedByUserId, null);
    equal(restored.removedReason, null);
    equal(removeThread(started.id, MOD).removedReason, null);
  });

  test("removeReply keeps the row, so the replies under it stay, and restoreReply clears it", () => {
    setUp();

    const started = thread(category().id);
    const top = reply(started.id, "Top");
    const nested = reply(started.id, "Nested", top.id);
    const removed = removeReply(top.id, MOD, "Off topic");

    assert(removed.removedAt instanceof Date, "the reply has a removedAt");
    equal(removed.removedByUserId, MOD);
    equal(removed.removedReason, "Off topic");
    equal(listReplies(started.id).map((each) => each.id), [top.id, nested.id]);
    equal(findReply(nested.id).parentReplyId, top.id);
    equal(restoreReply(top.id).removedAt, null);
    assert(throws(() => removeReply(NO_ID, MOD)) instanceof NotFoundError);
    assert(throws(() => restoreReply(NO_ID)) instanceof NotFoundError);
  });

  test("listThreads puts pinned threads first, then the latest activity", () => {
    setUp();

    const general = category();
    const old = thread(general.id, "Old");
    const pinned = thread(general.id, "Pinned");
    const quiet = thread(general.id, "Quiet");
    const fresh = thread(general.id, "Fresh");

    age(old.id, 300);
    age(pinned.id, 200);
    age(quiet.id, 100);
    age(fresh.id, 50);
    setPinned(pinned.id, true);

    equal(listThreads().map((each) => each.title), ["Pinned", "Fresh", "Quiet", "Old"]);

    reply(old.id);

    equal(listThreads().map((each) => each.title), ["Pinned", "Old", "Fresh", "Quiet"]);
  });

  test("a thread's summary counts the replies that are not removed and names the last to reply", () => {
    setUp();

    const general = category("General");
    const started = thread(general.id);

    equal(listThreads()[0].replyCount, 0);
    equal(listThreads()[0].lastReplyUserId, null);

    reply(started.id, "One");

    const second = recordReply({ threadId: started.id, authorUserId: MOD, body: "Two" });

    db.query`
      update communityDiscuss.replies
      set createdAt = createdAt + interval '1 second'
      where id = ${second.id}
    `;

    const summary = listThreads()[0];

    equal(summary.replyCount, 2);
    equal(summary.lastReplyUserId, MOD);
    equal(summary.categoryName, "General");
    equal(summary.categorySlug, "general");
    equal(summary.authorUserId, ADA);

    removeReply(second.id, MOD);

    equal(listThreads()[0].replyCount, 1);
    equal(listThreads()[0].lastReplyUserId, BEN);
  });

  test("listThreads and countThreads filter by category, leave removed threads out, and page", () => {
    setUp();

    const general = category("General");
    const help = category("Help");
    const one = thread(general.id, "One");
    const two = thread(general.id, "Two");
    const three = thread(help.id, "Three");

    age(one.id, 30);
    age(two.id, 20);
    age(three.id, 10);
    removeThread(two.id, MOD);

    equal(listThreads().map((each) => each.title), ["Three", "One"]);
    equal(countThreads(), 2);
    equal(listThreads({ includeRemoved: true }).map((each) => each.title), ["Three", "Two", "One"]);
    equal(countThreads({ includeRemoved: true }), 3);
    equal(listThreads({ categoryId: general.id }).map((each) => each.title), ["One"]);
    equal(countThreads({ categoryId: general.id }), 1);
    equal(listThreads({ includeRemoved: true, pageSize: 2 }).map((each) => each.title), ["Three", "Two"]);
    equal(listThreads({ includeRemoved: true, pageSize: 2, page: 2 }).map((each) => each.title), ["One"]);
    equal(listThreads({ includeRemoved: true, pageSize: 2, page: 3 }), []);
  });

  test("follow, unfollow, isFollowing and followers", () => {
    setUp();

    const started = thread(category().id);

    follow(started.id, BEN);
    follow(started.id, BEN);

    equal(followers(started.id), [ADA, BEN]);
    equal(isFollowing(started.id, BEN), true);

    unfollow(started.id, ADA);

    equal(followers(started.id), [BEN]);
    equal(isFollowing(started.id, ADA), false);
  });

  test("threadUrl starts with the siteUrl and path options", () => {
    setUp(ADA, {}, { siteUrl: "https://example.com", path: "/talk" });

    equal(threadUrl("abc"), "https://example.com/talk/threads/abc");
    equal(threadUrl("abc", "def"), "https://example.com/talk/threads/abc#reply-def");

    setUp();

    equal(threadUrl("abc"), "/d/threads/abc");
  });

  test("findThread and findReply throw NotFoundError for an id that does not exist", () => {
    setUp();

    assert(throws(() => findThread(NO_ID)) instanceof NotFoundError);
    assert(throws(() => findThread("nope")) instanceof NotFoundError);
    assert(throws(() => findReply(NO_ID)) instanceof NotFoundError);
  });
});
