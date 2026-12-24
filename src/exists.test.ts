import { ForbiddenError, NotFoundError, test, assert, equal, throws } from "@elements/app";
import { CommunityDiscussAction, ReactionKind } from "./models";
import categoryLoad from "./pages/category";
import newThreadLoad from "./pages/new-thread";
import threadLoad from "./pages/thread";
import * as rpc from "./rpc";
import { removeThread } from "./threads";
import { BEN, MOD, NO_ID, RESPONSE, allowOnly, category, counts, reply, request, setUp, thread } from "./test-data";

/* The ids one call is made with: those of rows that exist, or ids no row has. */
interface Ids {
  thread: string;
  reply: string;
  category: string;
  slug: string;

  /** A thread every person reads, for a call that names a reply of another thread. */
  open: string;
}

type Call = (ids: Ids) => unknown;

/*
 * Every function a browser can reach that takes an id, a slug or anything
 * else that names one row: the two pages, and each `@rpc` function. A
 * function with more than one way to name a row has a line for each. An
 * `@rpc` function that takes no id is null. The first test fails for a
 * function of src/rpc.ts with no line here.
 */
const PAGES: Record<string, Call> = {
  "thread load": (ids) => threadLoad(request({ id: ids.thread }), RESPONSE),
  "category load": (ids) => categoryLoad(request({ slug: ids.slug }), RESPONSE),
};

const RPCS: Record<string, Record<string, Call> | null> = {
  refreshThread: {
    refreshThread: (ids) => rpc.refreshThread(ids.thread),
  },
  createThread: {
    createThread: (ids) => rpc.createThread({ categoryId: ids.category, title: "New", body: "Text" }),
    "createThread with no title": (ids) => rpc.createThread({ categoryId: ids.category, title: "", body: "" }),
  },
  postReply: {
    postReply: (ids) => rpc.postReply({ threadId: ids.thread, parentReplyId: null, body: "Hi" }),
    "postReply to a reply": (ids) => rpc.postReply({ threadId: ids.open, parentReplyId: ids.reply, body: "Hi" }),
  },
  editThread: {
    editThread: (ids) => rpc.editThread(ids.thread, { title: "Changed", body: "Changed" }),
  },
  editReply: {
    editReply: (ids) => rpc.editReply(ids.reply, "Changed"),
  },
  removePost: {
    removePost: (ids) => rpc.removePost(ids.thread, null, null),
    "removePost of a reply": (ids) => rpc.removePost(ids.open, ids.reply, null),
  },
  restorePost: {
    restorePost: (ids) => rpc.restorePost(ids.thread, null),
    "restorePost of a reply": (ids) => rpc.restorePost(ids.open, ids.reply),
  },
  pinThread: {
    pinThread: (ids) => rpc.pinThread(ids.thread, true),
  },
  lockThread: {
    lockThread: (ids) => rpc.lockThread(ids.thread, true),
  },
  react: {
    react: (ids) => rpc.react(ids.thread, null, ReactionKind.Heart),
    "react to a reply": (ids) => rpc.react(ids.thread, ids.reply, ReactionKind.Heart),
    "react to a reply of another thread": (ids) => rpc.react(ids.open, ids.reply, ReactionKind.Heart),
  },
  followThread: {
    followThread: (ids) => rpc.followThread(ids.thread, true),
    "followThread false": (ids) => rpc.followThread(ids.thread, false),
  },
  saveCategory: {
    saveCategory: (ids) => rpc.saveCategory({ id: ids.category, name: "Renamed" }),
  },
  removeCategory: {
    removeCategory: (ids) => rpc.removeCategory(ids.category),
  },
  archiveCategory: {
    archiveCategory: (ids) => rpc.archiveCategory(ids.category, true),
  },
  moveCategory: {
    moveCategory: (ids) => rpc.moveCategory(ids.category, 1),
  },
  refreshCategories: null,
};

/* Every line of the two tables, by its name. */
function entryPoints(): Record<string, Call> {
  const calls: Record<string, Call> = { ...PAGES };

  for (const lines of Object.values(RPCS)) {
    Object.assign(calls, lines ?? {});
  }

  return calls;
}

/* A forum with a category every person reads and one only Mo reads, which
   holds a thread with a reply. */
function forum() {
  const open = category("Exists Open", 0);
  const staff = category("Exists Staff", 1);
  const shown = thread(open.id, "A thread in the open");
  const hidden = thread(staff.id, "A thread for staff");
  const answer = reply(hidden.id, "A staff answer.");

  const existing: Ids = { thread: hidden.id, reply: answer.id, category: staff.id, slug: staff.slug, open: shown.id };
  const missing: Ids = { thread: NO_ID, reply: NO_ID, category: NO_ID, slug: "no-such-category", open: shown.id };

  return { open, staff, shown, hidden, answer, existing, missing };
}

/* An app whose hook lets Mo do everything, and lets every other person read
   and post everywhere but in the staff category, which it is told by its id. */
function staffOnly(staffCategoryId: string, userId: string | null): void {
  setUp(userId, {
    authorize: (action, about) => {
      if (about.userId === MOD) {
        return true;
      }

      return action !== CommunityDiscussAction.Moderate && about.categoryId !== staffCategoryId;
    },
  });
}

/* What a caller is answered: the error's class, its status and its text. */
function answerOf(call: () => unknown): string {
  const err = throws(call) as { constructor: { name: string }; statusCode?: number; message?: string } | undefined;

  if (!err) {
    return "no error";
  }

  return `${err.constructor.name} ${err.statusCode} ${err.message}`;
}

test("one answer for a row that exists and an id no row has", () => {
  test("the table names every rpc function src/rpc.ts exports", () => {
    // threadState is a server function of rpc.ts with no @rpc build tag.
    equal(Object.keys(RPCS).sort(), Object.keys(rpc).filter((name) => name !== "threadState").sort());
  });

  test("a person the hook keeps a category from is answered the same for its rows and for missing ones", () => {
    setUp();

    const made = forum();
    const before = counts();

    for (const userId of [BEN, null]) {
      staffOnly(made.staff.id, userId);

      for (const [name, call] of Object.entries(entryPoints())) {
        const forExisting = answerOf(() => call(made.existing));
        const forMissing = answerOf(() => call(made.missing));

        assert(forExisting !== "no error", `${name} refuses a row of the category`);
        equal(forExisting, forMissing, `${name}, as ${userId}`);
      }
    }

    equal(counts(), before);
  });

  test("a person the hook refuses every action is answered a ForbiddenError for every id", () => {
    setUp();

    const made = forum();
    const before = counts();

    allowOnly([], BEN);

    for (const [name, call] of Object.entries(entryPoints())) {
      const err = throws(() => call(made.existing));

      assert(err instanceof ForbiddenError, `${name} is refused, got ${err}`);
      equal(answerOf(() => call(made.existing)), answerOf(() => call(made.missing)), name);
    }

    equal(counts(), before);
  });

  test("a person the hook allows is answered a NotFoundError for an id no row has", () => {
    setUp();

    const made = forum();
    const before = counts();

    staffOnly(made.staff.id, MOD);

    for (const [name, call] of Object.entries(entryPoints())) {
      const err = throws(() => call(made.missing));

      assert(err instanceof NotFoundError, `${name} of a missing row, got ${err}`);
    }

    equal(counts(), before);
  });

  test("a reply of a removed thread is answered as a reply no row has", () => {
    setUp();

    const made = forum();
    const gone = thread(made.open.id, "A thread that is removed");
    const under = reply(gone.id, "A reply under it.");

    removeThread(gone.id, MOD);
    staffOnly(made.staff.id, BEN);

    equal(answerOf(() => rpc.editReply(under.id, "Changed")), answerOf(() => rpc.editReply(NO_ID, "Changed")));

    equal(
      answerOf(() => rpc.react(made.shown.id, under.id, ReactionKind.Heart)),
      answerOf(() => rpc.react(made.shown.id, NO_ID, ReactionKind.Heart)),
    );
  });

  test("the new thread page offers only the categories the hook lets the person read", () => {
    setUp();

    const made = forum();

    staffOnly(made.staff.id, BEN);

    const kept = newThreadLoad(request({}, { category: made.staff.slug }), RESPONSE);
    const none = newThreadLoad(request({}, { category: "no-such-category" }), RESPONSE);

    equal(kept, none);
    equal(kept.categories.map((each) => each.name).includes("Exists Staff"), false);

    staffOnly(made.staff.id, MOD);

    equal(newThreadLoad(request({}, { category: made.staff.slug }), RESPONSE).categoryId, made.staff.id);
  });
});
