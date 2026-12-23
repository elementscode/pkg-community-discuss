import { test, assert, equal, throws } from "@elements/app";
import { Reference, ReferenceSource } from "./models";
import threadLoad from "./pages/thread";
import { Thread } from "./pages/thread/template";
import { editReply, postReply } from "./rpc";
import { recordReply, recordThread, updateReply, updateThread } from "./threads";
import { ADA, BEN, LINKS, MOD, RESPONSE, category, community, counts, request, thread } from "./test-data";

const MARKERS = /<!--[\s\S]*?-->/g;

/** The issues an invented tracker holds. Issue 13 is private to Ben. */
const ISSUES: Record<string, { title: string; state: string; privateTo: string | null }> = {
  "12": { title: "Login fails on Safari", state: "Open", privateTo: null },
  "13": { title: "Refund for order 8841", state: "In progress", privateTo: BEN },
  "14": { title: "Dark mode", state: "Resolved", privateTo: null },
};

interface Noted {
  reference: Reference;
  from: ReferenceSource;
}

/*
 * Wires the package to the invented tracker the way an app wires it to an
 * issues package: `references` answers for the current viewer, and
 * `onReferenced` records what it is told.
 */
function wire(viewer: string | null, noted: Noted[] = []): Noted[] {
  community(viewer, {
    references: async (text) => {
      const found: Reference[] = [];

      for (const match of text.matchAll(/#(\d+)/g)) {
        const issue = ISSUES[match[1]];

        if (issue && (issue.privateTo === null || issue.privateTo === viewer || viewer === MOD)) {
          found.push({ token: match[0], url: `/issues/${match[1]}`, title: issue.title, state: issue.state, variant: "success" });
        }
      }

      return found;
    },
    onReferenced: async (reference, from) => {
      noted.push({ reference, from });
    },
  });

  return noted;
}

test("references", () => {
  test("a reply with #12 renders the link, the title and the state", () => {
    wire(ADA);

    const started = thread(category().id);

    recordReply({ threadId: started.id, authorUserId: BEN, body: "This is the same as #12, I think. Not #99." });

    const data = threadLoad(request({ id: started.id }), RESPONSE);
    const reply = data.thread.replies[0];

    equal(reply.references, [{ token: "#12", url: "/issues/12", title: "Login fails on Safari", state: "Open", variant: "success" }]);
    equal(reply.markdown, "This is the same as [#12](/issues/12), I think. Not #99.");
    equal(reply.body, "This is the same as #12, I think. Not #99.");

    const page = new Thread({ data, links: LINKS }).toHtml().replace(MARKERS, "");

    assert(/<a[^>]*href=['"]\/issues\/12['"][^>]*>#12<\/a>/.test(page), "the token is a link in the text");
    assert(page.includes("Login fails on Safari"), "the title is shown");
    assert(page.includes("Open"), "the state is shown");
    assert(!page.includes("/issues/99"), "an unknown token is not linked");
  });

  test("the thread's own body renders its references too", () => {
    wire(ADA);

    const started = thread(category().id, "Theme", "Follow-up to #14.");
    const data = threadLoad(request({ id: started.id }), RESPONSE);

    equal(data.thread.post.references.map((each) => each.title), ["Dark mode"]);
    equal(data.thread.post.markdown, "Follow-up to [#14](/issues/14).");
    assert(new Thread({ data, links: LINKS }).toHtml().includes("Resolved"), "the state is shown");
  });

  test("a private issue's title never reaches a viewer who cannot read the issue", () => {
    wire(BEN);

    const started = thread(category().id);

    recordReply({ threadId: started.id, authorUserId: BEN, body: "Mine is #13 and the public one is #12." });

    const forBen = threadLoad(request({ id: started.id }), RESPONSE);

    equal(forBen.thread.replies[0].references.map((each) => each.token), ["#13", "#12"]);
    assert(new Thread({ data: forBen, links: LINKS }).toHtml().includes("Refund for order 8841"), "the submitter sees the title");

    for (const viewer of [ADA, null]) {
      wire(viewer);

      const data = threadLoad(request({ id: started.id }), RESPONSE);
      const page = new Thread({ data, links: LINKS }).toHtml().replace(MARKERS, "");

      equal(data.thread.replies[0].references.map((each) => each.token), ["#12"]);
      equal(data.thread.replies[0].markdown, "Mine is #13 and the public one is [#12](/issues/12).");
      assert(!JSON.stringify(data.thread).includes("Refund"), "the private title is not in the page's data");
      assert(!page.includes("Refund for order 8841"), "the private title is not in the page");
      assert(!page.includes("/issues/13"), "the private issue is not linked");
      assert(page.includes("#13"), "the token stays as the text the person wrote");
    }
  });

  test("onReferenced is called once for each reference of a post, with the post it came from", () => {
    const noted = wire(BEN);
    const started = thread(category().id, "Checkout", "No reference here.");
    const reply = recordReply({ threadId: started.id, authorUserId: BEN, body: "See #12 and #12 again, and #14." });

    equal(noted.map((each) => each.reference.token), ["#12", "#14"]);
    equal(noted[0].from, {
      threadId: started.id,
      replyId: reply.id,
      title: "Checkout",
      byUserId: BEN,
    });
  });

  test("an edit that keeps a reference does not report it again, and a new reference is reported", () => {
    const noted = wire(BEN);
    const started = thread(category().id, "Checkout", "Like #12.");
    const reply = recordReply({ threadId: started.id, authorUserId: BEN, body: "Also #12." });
    const tokens = () => noted.map((each) => `${each.from.replyId === null ? "thread" : "reply"} ${each.reference.token}`);

    equal(tokens(), ["thread #12", "reply #12"]);

    updateReply(reply.id, "Also #12, reworded.", BEN);
    updateThread(started.id, { title: "Checkout", body: "Like #12, reworded." }, ADA);

    equal(tokens(), ["thread #12", "reply #12"]);

    editReply(reply.id, "Also #12 and #14.");

    equal(tokens(), ["thread #12", "reply #12", "reply #14"]);
    equal(noted[2].from.byUserId, BEN);
  });

  test("the same reference in two replies is reported for each reply", () => {
    const noted = wire(BEN);
    const started = thread(category().id);

    postReply({ threadId: started.id, parentReplyId: null, body: "It is #12." });
    postReply({ threadId: started.id, parentReplyId: null, body: "Yes, #12." });

    equal(noted.length, 2);
    assert(noted[0].from.replyId !== noted[1].from.replyId, "each report names its own reply");
  });

  test("a throw from onReferenced rolls the post back", () => {
    community(BEN, {
      references: () => [{ token: "#12", url: "/issues/12", title: "Login", state: "Open" }],
      onReferenced: async () => { throw new Error("tracker is down"); },
    });

    const general = category();
    const before = counts();
    const err = throws(() => recordThread({ categoryId: general.id, authorUserId: BEN, title: "T", body: "See #12." }));

    equal(err.message, "tracker is down");
    equal(counts(), before);
  });

  test("with no references hook a token is plain text and nothing is reported", () => {
    community(ADA);

    const started = thread(category().id, "T", "See #12.");
    const data = threadLoad(request({ id: started.id }), RESPONSE);

    equal(data.thread.post.references, []);
    equal(data.thread.post.markdown, "See #12.");
    equal((counts() as { notices: number }).notices, 0);
  });

  test("a reference with hostile text or an unsafe address cannot run script", () => {
    community(ADA, {
      references: () => [
        { token: "#12", url: "javascript:alert(1)", title: "<script>alert(2)</script>", state: "<img src=x onerror=alert(3)>" },
        { token: "#14", url: "/issues/14) [x](javascript:alert(4)", title: "T" },
        { token: "#15", url: "/issues/15", title: "<script>alert(5)</script>", state: "<img src=x onerror=alert(3)>" },
      ],
    });

    const started = thread(category().id, "T", "See #12 and #14. And #15.");
    const data = threadLoad(request({ id: started.id }), RESPONSE);
    const page = new Thread({ data, links: LINKS }).toHtml().replace(MARKERS, "");

    equal(data.thread.post.markdown, "See #12 and #14. And [#15](/issues/15).");
    equal(data.thread.post.references.map((each) => each.token), ["#15"]);
    assert(page.includes("&lt;script>alert(5)"), "the title is shown as text");
    assert(!page.includes("javascript:"), "no javascript: address");
    assert(!/<script[\s>]/i.test(page), "no script tag");
    assert(!/<img[^>]*\ssrc=['"]?x/i.test(page), "no image from the state");
  });
});
