import { AuthError, ForbiddenError, NotFoundError, test, assert, equal, throws } from "@elements/app";
import { configure } from "./configure";
import { CommunityDiscussAction, DiscussRequest, ReactionKind } from "./models";
import categoriesLoad from "./pages/categories";
import categoryLoad from "./pages/category";
import discussionsLoad from "./pages/discussions";
import newThreadLoad from "./pages/new-thread";
import searchLoad from "./pages/search";
import threadLoad from "./pages/thread";
import {
  archiveCategory,
  createThread,
  editReply,
  editThread,
  followThread,
  lockThread,
  moveCategory,
  pinThread,
  postReply,
  react,
  refreshCategories,
  refreshThread,
  removeCategory,
  removePost,
  restorePost,
  saveCategory,
} from "./rpc";
import * as rpc from "./rpc";
import { findReply, findThread, isFollowing, listReplies, removeReply, setLocked } from "./threads";
import { ADA, BEN, MOD, RESPONSE, allowOnly, category, community, counts, reply, request, setUp, thread } from "./test-data";

const ACTIONS = [CommunityDiscussAction.Read, CommunityDiscussAction.Post, CommunityDiscussAction.Moderate];

type Calls = Record<string, () => unknown>;

/* The rows the guarded functions act on, written with the functions that
   check no access, so they exist whatever the hook refuses. */
function rows() {
  const general = category("General");
  const empty = category("Empty");
  const started = thread(general.id);
  const answer = reply(started.id);
  const removed = reply(started.id, "Removed");

  removeReply(removed.id, MOD);

  return { general, empty, started, answer, removed };
}

type Rows = ReturnType<typeof rows>;

/* Every function a browser can reach, under the action it passes to the
   authorize hook. Ada is signed in and wrote the thread. */
function guarded(made: Rows): Record<CommunityDiscussAction, Calls> {
  return {
    [CommunityDiscussAction.Read]: {
      "discussions load": () => discussionsLoad(request(), RESPONSE),
      "category load": () => categoryLoad(request({ slug: "general" }), RESPONSE),
      "thread load": () => threadLoad(request({ id: made.started.id }), RESPONSE),
      "search load": () => searchLoad(request({}, { q: "deploy" }), RESPONSE),
      refreshThread: () => refreshThread(made.started.id),
    },

    [CommunityDiscussAction.Post]: {
      "new thread load": () => newThreadLoad(request(), RESPONSE),
      createThread: () => createThread({ categoryId: made.general.id, title: "New", body: "Text" }),
      postReply: () => postReply({ threadId: made.started.id, parentReplyId: null, body: "Hi" }),
      editThread: () => editThread(made.started.id, { title: "Changed", body: "Changed" }),
      editReply: () => editReply(made.answer.id, "Changed"),
      removePost: () => removePost(made.started.id, null, null),
      react: () => react(made.started.id, null, ReactionKind.Heart),
      followThread: () => followThread(made.started.id, false),
    },

    [CommunityDiscussAction.Moderate]: {
      pinThread: () => pinThread(made.started.id, true),
      lockThread: () => lockThread(made.started.id, true),
      restorePost: () => restorePost(made.started.id, made.removed.id),
      saveCategory: () => saveCategory({ name: "Ideas" }),
      removeCategory: () => removeCategory(made.empty.id),
      "categories load": () => categoriesLoad(request(), RESPONSE),
      refreshCategories: () => refreshCategories(),
      archiveCategory: () => archiveCategory(made.empty.id, true),
      moveCategory: () => moveCategory(made.empty.id, 1),
    },
  };
}

test("authorize", () => {
  test("with no authorize hook every page and every rpc function refuses and nothing is written", () => {
    setUp();

    const made = rows();
    const before = counts();

    configure({}, { currentUserId: () => ADA });

    for (const action of ACTIONS) {
      const calls = guarded(made)[action];

      for (const name of Object.keys(calls)) {
        assert(throws(calls[name]) instanceof ForbiddenError, `${name} refuses with no hook`);
      }
    }

    equal(counts(), before);
  });

  for (const refusedAction of ACTIONS) {
    test(`a hook that refuses ${CommunityDiscussAction[refusedAction]} refuses exactly its functions`, () => {
      setUp();

      const made = rows();
      const before = counts();

      // Editing or removing one's own post asks for Post, and the page of a
      // thread asks for Read first, so the other actions are all allowed.
      allowOnly(ACTIONS.filter((action) => action !== refusedAction));

      const refusedCalls = guarded(made)[refusedAction];

      for (const name of Object.keys(refusedCalls)) {
        const err = throws(refusedCalls[name]);

        assert(err instanceof ForbiddenError, `${name} is refused, got ${err}`);
      }

      equal(counts(), before);

      for (const action of ACTIONS) {
        if (action === refusedAction) {
          continue;
        }

        const calls = guarded(made)[action];
        const first = Object.keys(calls)[0];

        calls[first]();
      }
    });
  }

  test("an async authorize hook that rejects refuses before anything is read or written", () => {
    setUp();

    const made = rows();
    const before = counts();

    setUp(ADA, {
      authorize: async () => {
        await new Promise((done) => setTimeout(done, 5));

        throw new ForbiddenError("not you");
      },
    });

    for (const action of ACTIONS) {
      const calls = guarded(made)[action];

      for (const name of Object.keys(calls)) {
        const err = throws(calls[name]);

        assert(err instanceof ForbiddenError, `${name} is refused by the async hook, got ${err}`);
        equal(err.message, "not you");
      }
    }

    equal(counts(), before);
    equal(findThread(made.started.id).title, made.started.title);
    equal(isFollowing(made.started.id, ADA), true);
  });

  test("a hook that returns nothing is refused, and so is any value that is not true", () => {
    setUp();

    const made = rows();
    const before = counts();
    const answers: unknown[] = [undefined, null, 1, "true", {}, false];

    for (const answer of answers) {
      setUp(ADA, { authorize: (() => answer) as unknown as () => boolean });

      for (const action of ACTIONS) {
        const calls = guarded(made)[action];

        for (const name of Object.keys(calls)) {
          assert(throws(calls[name]) instanceof ForbiddenError, `${name} refuses a hook that returns ${String(answer)}`);
        }
      }
    }

    equal(counts(), before);
  });

  test("an async hook that returns true is allowed", () => {
    setUp();

    const made = rows();

    setUp(ADA, {
      authorize: async () => {
        await new Promise((done) => setTimeout(done, 5));

        return true;
      },
    });

    for (const action of ACTIONS) {
      const calls = guarded(made)[action];
      const first = Object.keys(calls)[0];

      calls[first]();
    }

    equal(postReply({ threadId: made.started.id, parentReplyId: null, body: "Allowed" }).replyCount, 2);
    equal(discussionsLoad(request(), RESPONSE).canPost, true);
    equal(discussionsLoad(request(), RESPONSE).canModerate, true);
  });

  test("an async hook that returns false is refused and nothing is written", () => {
    setUp();

    const made = rows();
    const before = counts();

    setUp(ADA, {
      authorize: async () => {
        await new Promise((done) => setTimeout(done, 5));

        return false;
      },
    });

    for (const action of ACTIONS) {
      const calls = guarded(made)[action];

      for (const name of Object.keys(calls)) {
        assert(throws(calls[name]) instanceof ForbiddenError, `${name} is refused by the async hook`);
      }
    }

    equal(counts(), before);
  });

  test("the package allows nothing on its own: a visitor reads only when the hook returns true for Read with no user", () => {
    setUp();

    const made = rows();

    setUp(null, { authorize: (action, about) => action === CommunityDiscussAction.Read && about.userId === null });

    equal(discussionsLoad(request(), RESPONSE).signedIn, false);
    equal(threadLoad(request({ id: made.started.id }), RESPONSE).canPost, false);

    setUp(null, { authorize: (action, about) => about.userId !== null });

    assert(throws(() => discussionsLoad(request(), RESPONSE)) instanceof ForbiddenError);
    assert(throws(() => threadLoad(request({ id: made.started.id }), RESPONSE)) instanceof ForbiddenError);
    assert(throws(() => searchLoad(request({}, { q: "deploy" }), RESPONSE)) instanceof ForbiddenError);
    assert(throws(() => refreshThread(made.started.id)) instanceof ForbiddenError);
  });

  test("an AuthError the hook throws passes through a page's own check and counts as no for a control", () => {
    setUp();

    const made = rows();

    setUp(BEN, {
      authorize: (action) => {
        if (action !== CommunityDiscussAction.Read) {
          throw new AuthError("sign in");
        }

        return true;
      },
    });

    const data = threadLoad(request({ id: made.started.id }), RESPONSE);

    equal(data.canPost, false);
    equal(data.canModerate, false);
    assert(throws(() => pinThread(made.started.id, true)) instanceof AuthError);
  });

  test("the table of guarded functions names every @rpc function of the package", () => {
    const made = { general: { id: "" }, empty: { id: "" }, started: { id: "" }, answer: { id: "" }, removed: { id: "" } };
    const calls = guarded(made as unknown as Rows);

    const named = ACTIONS.flatMap((action) => Object.keys(calls[action])).filter((name) => !name.endsWith(" load"));

    // threadState is a server function of rpc.ts with no @rpc build tag.
    equal(named.sort(), Object.keys(rpc).filter((name) => name !== "threadState").sort());
  });

  test("a visitor who is not signed in is refused every function but reading, with a hook that allows everything, and the hook is asked for Read alone", () => {
    setUp();

    const made = rows();
    const before = counts();
    const asked: CommunityDiscussAction[] = [];

    setUp(null, {
      authorize: (action) => {
        asked.push(action);

        return true;
      },
    });

    const calls = guarded(made);

    for (const action of [CommunityDiscussAction.Post, CommunityDiscussAction.Moderate]) {
      for (const name of Object.keys(calls[action])) {
        const err = throws(calls[action][name]);

        // The new thread page throws an AuthError for a visitor, which the
        // app answers with its sign-in page.
        if (name === "new thread load") {
          assert(err instanceof AuthError, `${name} refuses a visitor, got ${err}`);
          continue;
        }

        assert(err instanceof ForbiddenError, `${name} refuses a visitor, got ${err}`);
        equal([name, err.message], [name, ""]);
      }
    }

    equal(asked, []);
    equal(counts(), before);

    // With no currentUserId hook the person is nobody too.
    configure({}, { authorize: () => true });

    assert(throws(() => createThread({ categoryId: made.general.id, title: "New", body: "Text" })) instanceof ForbiddenError);
    assert(throws(() => categoriesLoad(request(), RESPONSE)) instanceof ForbiddenError);
    equal(counts(), before);
  });

  test("the hook is given the action, the current user and what the action is about", () => {
    const asked: { action: CommunityDiscussAction; about: DiscussRequest }[] = [];

    setUp(BEN, {
      authorize: (action, about) => {
        asked.push({ action, about });

        return true;
      },
    });

    const made = rows();

    asked.length = 0;
    postReply({ threadId: made.started.id, parentReplyId: made.answer.id, body: "Buy my course" });

    equal(asked[0].action, CommunityDiscussAction.Post);
    equal(asked[0].about, {
      operation: "postReply",
      threadId: made.started.id,
      replyId: made.answer.id,
      body: "Buy my course",
      userId: BEN,
    });

    asked.length = 0;
    createThread({ categoryId: made.general.id, title: "Hello", body: "Text" });

    equal(asked[0].about, {
      operation: "createThread",
      categoryId: made.general.id,
      title: "Hello",
      body: "Text",
      userId: BEN,
    });
  });

  test("a hook can refuse by what is posted, which is where a spam check goes", () => {
    setUp(BEN, {
      authorize: (action, about) => {
        if (action === CommunityDiscussAction.Post && (about.body ?? "").includes("casino")) {
          throw new ForbiddenError("That looks like spam.");
        }

        return true;
      },
    });

    const made = rows();
    const before = counts();
    const err = throws(() => postReply({ threadId: made.started.id, parentReplyId: null, body: "Best casino bonus" }));

    equal(err.message, "That looks like spam.");
    equal(counts(), before);
    equal(postReply({ threadId: made.started.id, parentReplyId: null, body: "Thanks" }).replyCount, 2);
  });

  test("a visitor who is not signed in reads when the hook allows it and cannot post even when the hook allows that", () => {
    setUp(null);

    const made = rows();
    const before = counts();
    const calls = guarded(made);

    for (const name of Object.keys(calls[CommunityDiscussAction.Read])) {
      calls[CommunityDiscussAction.Read][name]();
    }

    for (const action of [CommunityDiscussAction.Post, CommunityDiscussAction.Moderate]) {
      for (const name of Object.keys(calls[action])) {
        if (name === "new thread load") {
          continue;
        }

        assert(throws(calls[action][name]) instanceof ForbiddenError, `${name} refuses a visitor`);
      }
    }

    equal(counts(), before);
  });

  test("a member edits and removes their own posts and nobody else's", () => {
    community(BEN);

    const made = rows();

    assert(throws(() => editThread(made.started.id, { title: "Mine now", body: "x" })) instanceof ForbiddenError);
    assert(throws(() => removePost(made.started.id, null, null)) instanceof ForbiddenError);
    equal(findThread(made.started.id).title, made.started.title);
    equal(findThread(made.started.id).removedAt, null);

    editReply(made.answer.id, "Edited by Ben");

    equal(findReply(made.answer.id).body, "Edited by Ben");

    removePost(made.started.id, made.answer.id, "ignored reason");

    equal(findReply(made.answer.id).removedByUserId, BEN);

    community(ADA);

    assert(throws(() => editReply(made.answer.id, "Ada was here")) instanceof ForbiddenError);
    assert(throws(() => restorePost(made.started.id, made.answer.id)) instanceof ForbiddenError);
    assert(throws(() => pinThread(made.started.id, true)) instanceof ForbiddenError);
    assert(throws(() => lockThread(made.started.id, true)) instanceof ForbiddenError);
    assert(throws(() => saveCategory({ name: "Mine" })) instanceof ForbiddenError);

    equal(editThread(made.started.id, { title: "Edited by Ada", body: "Body" }).title, "Edited by Ada");
  });

  test("a moderator edits, removes with a reason, restores, pins and locks", () => {
    community(MOD);

    const made = rows();

    equal(editReply(made.answer.id, "Tidied").replies[0].body, "Tidied");
    equal(removePost(made.started.id, made.answer.id, "Off topic").replies[0].removedReason, "Off topic");
    equal(findReply(made.answer.id).removedByUserId, MOD);
    equal(restorePost(made.started.id, made.answer.id).replies[0].removed, false);
    equal(pinThread(made.started.id, true).pinned, true);
    equal(lockThread(made.started.id, true).locked, true);
    equal(removePost(made.started.id, null, "Spam").removed, true);
    equal(restorePost(made.started.id, null).removed, false);
    equal(saveCategory({ name: "Ideas" }).slug, "ideas");
    removeCategory(made.empty.id);
  });

  test("a locked thread takes a reply from a moderator and from nobody else", () => {
    community(BEN);

    const made = rows();

    setLocked(made.started.id, true);

    const err = throws(() => postReply({ threadId: made.started.id, parentReplyId: null, body: "Hi" }));

    assert(err instanceof ForbiddenError);
    equal(err.message, "This thread is locked.");
    equal(listReplies(made.started.id).length, 2);

    community(MOD);
    postReply({ threadId: made.started.id, parentReplyId: null, body: "Closing note" });

    equal(listReplies(made.started.id).length, 3);
  });

  test("removePost and restorePost refuse a reply of another thread", () => {
    community(MOD);

    const made = rows();
    const other = thread(made.general.id, "Other");

    assert(throws(() => removePost(other.id, made.answer.id, null)) instanceof NotFoundError);
    assert(throws(() => restorePost(other.id, made.removed.id)) instanceof NotFoundError);
    equal(findReply(made.answer.id).removedAt, null);
  });

  test("react and followThread act for the current person", () => {
    community(BEN);

    const made = rows();

    equal(react(made.started.id, null, ReactionKind.Rocket).post.reactions, [{ kind: ReactionKind.Rocket, count: 1, mine: true }]);
    equal(react(made.started.id, null, ReactionKind.Rocket).post.reactions, []);
    assert(throws(() => react(made.started.id, null, "applause" as ReactionKind)) instanceof NotFoundError);
    equal(followThread(made.started.id, false), false);
    equal(isFollowing(made.started.id, BEN), false);
    equal(followThread(made.started.id, true), true);
    equal(isFollowing(made.started.id, BEN), true);
    equal(refreshThread(made.started.id).following, true);
  });
});
