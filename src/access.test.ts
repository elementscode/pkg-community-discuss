import { NotFoundError, test, assert, equal, throws } from "@elements/app";
import { CommunityDiscussAction, DiscussRequest, ReactionKind } from "./models";
import categoryLoad from "./pages/category";
import discussionsLoad from "./pages/discussions";
import searchLoad from "./pages/search";
import threadLoad from "./pages/thread";
import {
  editReply,
  editThread,
  followThread,
  lockThread,
  pinThread,
  postReply,
  react,
  refreshThread,
  removePost,
} from "./rpc";
import { follow, isFollowing, removeReply, removeThread } from "./threads";
import { ADA, BEN, MOD, RESPONSE, category, counts, reply, request, setUp, thread } from "./test-data";

/* A forum with a category every person reads and one only Mo reads, each
   with a thread that holds the word "quokka". */
function forum() {
  const open = category("Access Open", 0);
  const staff = category("Access Staff", 1);
  const shown = thread(open.id, "Quokka in the open", "A quokka for everybody.");
  const hidden = thread(staff.id, "Quokka for staff", "A quokka for the staff alone.");
  const answer = reply(hidden.id, "A staff answer.");

  return { open, staff, shown, hidden, answer };
}

/* An app whose hook lets Mo do everything, and lets every other person read
   and post everywhere but in the staff category. It is told the category
   by its id, and keeps what it was asked. */
function staffOnly(staffCategoryId: string, userId: string | null, asked: DiscussRequest[] = []): void {
  setUp(userId, {
    authorize: (action, about) => {
      asked.push(about);

      if (about.userId === MOD) {
        return true;
      }

      return action !== CommunityDiscussAction.Moderate && about.categoryId !== staffCategoryId;
    },
  });
}

test("what the authorize hook allows by category", () => {
  test("the discussions page lists the categories and threads the hook allows, and counts no other", () => {
    setUp();

    const made = forum();

    for (const userId of [BEN, null]) {
      staffOnly(made.staff.id, userId);

      const data = discussionsLoad(request(), RESPONSE);

      equal(data.categories.map((each) => each.name), ["Access Open"]);
      equal(data.threads.map((each) => each.title), ["Quokka in the open"]);
      equal(data.paging.total, 1);
    }

    staffOnly(made.staff.id, MOD);

    const all = discussionsLoad(request(), RESPONSE);

    equal(all.categories.map((each) => each.name), ["Access Open", "Access Staff"]);
    equal(all.paging.total, 2);
  });

  test("the search page finds only threads of the categories the hook allows", () => {
    setUp();

    const made = forum();

    staffOnly(made.staff.id, BEN);

    const data = searchLoad(request({}, { q: "quokka" }), RESPONSE);

    equal(data.hits.map((hit) => hit.thread.title), ["Quokka in the open"]);
    equal(data.found, "1 thread");
    equal(data.paging.total, 1);
    equal(searchLoad(request({}, { q: "staff" }), RESPONSE).hits, []);

    staffOnly(made.staff.id, MOD);

    equal(searchLoad(request({}, { q: "quokka" }), RESPONSE).paging.total, 2);
  });

  test("the category page asks the hook about the category by its id, and lists only the categories the hook allows", () => {
    setUp();

    const made = forum();
    const asked: DiscussRequest[] = [];

    staffOnly(made.staff.id, BEN, asked);

    // A category the hook refuses is not found, as a slug no category has.
    assert(throws(() => categoryLoad(request({ slug: made.staff.slug }), RESPONSE)) instanceof NotFoundError);
    assert(asked.some((about) => about.operation === "category page" && about.categoryId === made.staff.id));

    const data = categoryLoad(request({ slug: made.open.slug }), RESPONSE);

    equal(data.categories.map((each) => each.name), ["Access Open"]);
    equal(data.threads.map((each) => each.title), ["Quokka in the open"]);
  });

  test("the thread page and every function that returns a thread refuse a thread of a category the hook refuses, and write nothing", () => {
    setUp();

    const made = forum();
    const before = counts();

    staffOnly(made.staff.id, BEN);

    const calls: Record<string, () => unknown> = {
      "thread load": () => threadLoad(request({ id: made.hidden.id }), RESPONSE),
      refreshThread: () => refreshThread(made.hidden.id),
      postReply: () => postReply({ threadId: made.hidden.id, parentReplyId: null, body: "Hi" }),
      "postReply to a reply": () => postReply({ threadId: made.hidden.id, parentReplyId: made.answer.id, body: "Hi" }),
      editReply: () => editReply(made.answer.id, "Mine"),
      react: () => react(made.hidden.id, null, ReactionKind.Heart),
      "react to a reply": () => react(made.hidden.id, made.answer.id, ReactionKind.Heart),
      followThread: () => followThread(made.hidden.id, true),
      "followThread false": () => followThread(made.hidden.id, false),
      removePost: () => removePost(made.hidden.id, made.answer.id, null),
    };

    // A thread of a category the hook refuses is not found, as an id no
    // thread has.
    for (const [name, call] of Object.entries(calls)) {
      assert(throws(call) instanceof NotFoundError, `${name} is refused`);
    }

    equal(counts(), before);
    equal(refreshThread(made.shown.id).title, "Quokka in the open");
  });

  test("a removed thread takes no reply, edit, reaction or follower, and a removed reply no edit, reaction or answer", () => {
    setUp();

    const made = forum();
    const gone = reply(made.shown.id, "A reply that is removed.");

    removeReply(gone.id, MOD);

    // Mo may do everything, and Ada wrote the thread.
    for (const userId of [MOD, ADA, BEN]) {
      setUp(userId);

      const before = counts();

      const onReply: Record<string, () => unknown> = {
        editReply: () => editReply(gone.id, "Changed"),
        react: () => react(made.shown.id, gone.id, ReactionKind.Heart),
        postReply: () => postReply({ threadId: made.shown.id, parentReplyId: gone.id, body: "An answer" }),
      };

      for (const [name, call] of Object.entries(onReply)) {
        assert(throws(call) instanceof NotFoundError, `${name} on a removed reply, as ${userId}`);
      }

      equal(counts(), before);
    }

    follow(made.shown.id, BEN);
    removeThread(made.shown.id, MOD);

    for (const userId of [MOD, ADA, BEN]) {
      setUp(userId);

      const before = counts();

      const onThread: Record<string, () => unknown> = {
        postReply: () => postReply({ threadId: made.shown.id, parentReplyId: null, body: "Hi" }),
        editThread: () => editThread(made.shown.id, { title: "Changed", body: "Changed" }),
        react: () => react(made.shown.id, null, ReactionKind.Heart),
        followThread: () => followThread(made.shown.id, true),
      };

      for (const [name, call] of Object.entries(onThread)) {
        assert(throws(call) instanceof NotFoundError, `${name} on a removed thread, as ${userId}`);
      }

      equal(counts(), before);
    }

    // A person stops following a removed thread, and a moderator still pins and locks it.
    setUp(BEN);
    equal(followThread(made.shown.id, false), false);
    equal(isFollowing(made.shown.id, BEN), false);

    setUp(MOD);
    equal(pinThread(made.shown.id, true).pinned, true);
    equal(lockThread(made.shown.id, true).locked, true);
  });
});
