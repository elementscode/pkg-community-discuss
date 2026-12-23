import { NotFoundError, test, assert, equal, throws } from "@elements/app";
import { REACTION_KINDS, ReactionKind } from "./models";
import { reactionCounts, toggleReaction } from "./reactions";
import { ADA, BEN, NO_ID, category, reply, setUp, thread } from "./test-data";

test("reactions", () => {
  test("toggleReaction adds a reaction and takes it away the second time", () => {
    setUp();

    const started = thread(category().id);

    equal(toggleReaction(started.id, null, ADA, ReactionKind.Heart), true);
    equal(reactionCounts(started.id, ADA).get(""), [{ kind: ReactionKind.Heart, count: 1, mine: true }]);
    equal(toggleReaction(started.id, null, ADA, ReactionKind.Heart), false);
    equal(reactionCounts(started.id, ADA).size, 0);
  });

  test("every reaction kind is stored and read back as its enum member", () => {
    setUp();

    const started = thread(category().id);

    for (const kind of REACTION_KINDS) {
      toggleReaction(started.id, null, ADA, kind);
    }

    equal(reactionCounts(started.id, ADA).get("")!.map((each) => each.kind), REACTION_KINDS);
  });

  test("reactionCounts counts by post and marks the viewer's own", () => {
    setUp();

    const started = thread(category().id);
    const answer = reply(started.id);

    toggleReaction(started.id, null, ADA, ReactionKind.Rocket);
    toggleReaction(started.id, null, BEN, ReactionKind.Rocket);
    toggleReaction(started.id, null, BEN, ReactionKind.ThumbsUp);
    toggleReaction(started.id, answer.id, BEN, ReactionKind.Eyes);

    const forAda = reactionCounts(started.id, ADA);

    equal(forAda.get(""), [
      { kind: ReactionKind.ThumbsUp, count: 1, mine: false },
      { kind: ReactionKind.Rocket, count: 2, mine: true },
    ]);
    equal(forAda.get(answer.id), [{ kind: ReactionKind.Eyes, count: 1, mine: false }]);
    equal(reactionCounts(started.id, null).get("")!.map((each) => each.mine), [false, false]);
    equal(reactionCounts(started.id, BEN).get(answer.id)![0].mine, true);
  });

  test("toggleReaction refuses a thread or a reply that does not exist", () => {
    setUp();

    const started = thread(category().id);

    assert(throws(() => toggleReaction(NO_ID, null, ADA, ReactionKind.Heart)) instanceof NotFoundError);
    assert(throws(() => toggleReaction(started.id, NO_ID, ADA, ReactionKind.Heart)) instanceof NotFoundError);
  });
});
