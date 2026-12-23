import { test, assert, equal } from "@elements/app";
import {
  REACTION_KINDS,
  ReactionKind,
  ago,
  countText,
  initials,
  linkReferences,
  reactionEmoji,
  reactionName,
  safeReferenceUrl,
  slugify,
} from "./models";

const NOW = new Date("2026-12-23T12:00:00Z");

function before(seconds: number): Date {
  return new Date(NOW.getTime() - seconds * 1000);
}

const ISSUE = { token: "#12", url: "/issues/12", title: "Login fails", state: "Open" };

test("models", () => {
  test("ago writes how long ago an instant was", () => {
    equal(ago(before(5), NOW), "just now");
    equal(ago(before(60 * 5), NOW), "5m ago");
    equal(ago(before(3600 * 3), NOW), "3h ago");
    equal(ago(before(86400 * 4), NOW), "4d ago");
    equal(ago(new Date("2026-08-04T10:00:00Z"), NOW), "Aug 4");
    equal(ago(new Date("2025-08-04T10:00:00Z"), NOW), "Aug 4, 2025");
    equal(ago(new Date(NOW.getTime() + 5000), NOW), "just now");
  });

  test("countText picks the singular for one", () => {
    equal(countText(0, "reply", "replies"), "0 replies");
    equal(countText(1, "reply", "replies"), "1 reply");
    equal(countText(2, "reply", "replies"), "2 replies");
  });

  test("slugify makes a name a URL slug", () => {
    equal(slugify("Show and Tell"), "show-and-tell");
    equal(slugify("  Q&A / Help!  "), "q-a-help");
    equal(slugify("!!!"), "");
  });

  test("initials takes the first letters of a name", () => {
    equal(initials("Ada Park"), "AP");
    equal(initials("mo"), "M");
    equal(initials("Ana Maria de Souza"), "AS");
    equal(initials("  "), "?");
  });

  test("every reaction has an emoji and a name", () => {
    equal(Object.values(ReactionKind), REACTION_KINDS);

    for (const kind of REACTION_KINDS) {
      assert(reactionEmoji(kind).length > 0, `${kind} has an emoji`);
      assert(reactionName(kind).length > 0, `${kind} has a name`);
    }
  });

  test("safeReferenceUrl accepts a path of the site and an http or https URL", () => {
    assert(safeReferenceUrl("/issues/12"));
    assert(safeReferenceUrl("https://example.com/issues/12"));
    assert(!safeReferenceUrl("javascript:alert(1)"));
    assert(!safeReferenceUrl("//evil.example/x"));
    assert(!safeReferenceUrl("/issues/12) [x](javascript:alert(1)"));
    assert(!safeReferenceUrl("/a b"));
    assert(!safeReferenceUrl(""));
  });

  test("linkReferences makes a known token a link", () => {
    equal(linkReferences("See #12 for the cause.", [ISSUE]), "See [#12](/issues/12) for the cause.");
    equal(linkReferences("#12", [ISSUE]), "[#12](/issues/12)");
    equal(linkReferences("(#12)", [ISSUE]), "([#12](/issues/12))");
    equal(linkReferences("#12 and #12", [ISSUE]), "[#12](/issues/12) and [#12](/issues/12)");
  });

  test("linkReferences leaves a token that is part of a longer word", () => {
    equal(linkReferences("See #123 and a#12 and #12-b.", [ISSUE]), "See #123 and a#12 and #12-b.");
  });

  test("linkReferences leaves code as written", () => {
    equal(linkReferences("Run `git show #12` now", [ISSUE]), "Run `git show #12` now");
    equal(linkReferences("```\n#12\n```\n#12", [ISSUE]), "```\n#12\n```\n[#12](/issues/12)");
  });

  test("linkReferences leaves a token whose URL is not safe", () => {
    equal(linkReferences("See #12.", [{ ...ISSUE, url: "javascript:alert(1)" }]), "See #12.");
    equal(linkReferences("See #12.", []), "See #12.");
  });
});
