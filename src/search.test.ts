import { test, assert, equal } from "@elements/app";
import { searchThreads } from "./search";
import { removeReply, removeThread } from "./threads";
import { MOD, category, reply, setUp, thread } from "./test-data";

test("search", () => {
  test("searchThreads finds a word of a title, of a body and of a reply", () => {
    setUp();

    const general = category();
    const deploy = thread(general.id, "Deploy fails on Tuesday", "The command exits early.");
    const billing = thread(general.id, "Invoice question", "Where is the receipt for my subscription?");
    const colors = thread(general.id, "Theme colors", "Picking an accent.");

    reply(colors.id, "The gradient looks washed out on a projector.");

    equal(searchThreads("deploy").rows.map((row) => row.id), [deploy.id]);
    equal(searchThreads("receipt").rows.map((row) => row.id), [billing.id]);
    equal(searchThreads("projector").rows.map((row) => row.id), [colors.id]);
    equal(searchThreads("deploying").rows.map((row) => row.id), [deploy.id]);
    equal(searchThreads("projector").total, 1);
    assert(searchThreads("projector").rows[0].excerpt.includes("projector"), "the excerpt has the words around the match");
    assert(searchThreads("receipt").rows[0].excerpt.includes("receipt"), "the excerpt is from the body");
  });

  test("a thread that matches in its body and in a reply is returned once", () => {
    setUp();

    const started = thread(category().id, "Slow build", "The build takes minutes.");

    reply(started.id, "My build is slow too.");
    reply(started.id, "Which build step?");

    const found = searchThreads("build");

    equal(found.total, 1);
    equal(found.rows.map((row) => row.id), [started.id]);
    equal(found.rows[0].replyCount, 2);
  });

  test("a match in the title ranks above a match in a body", () => {
    setUp();

    const general = category();
    const inBody = thread(general.id, "Question", "It is about webhooks.");
    const inTitle = thread(general.id, "Webhooks", "A question.");

    equal(searchThreads("webhooks").rows.map((row) => row.id), [inTitle.id, inBody.id]);
  });

  test("quotes find a phrase and a minus leaves a word out", () => {
    setUp();

    const general = category();
    const phrase = thread(general.id, "One", "the quick brown fox");
    const apart = thread(general.id, "Two", "a brown dog and a quick cat");

    equal(searchThreads("\"quick brown\"").rows.map((row) => row.id), [phrase.id]);
    equal(searchThreads("brown -dog").rows.map((row) => row.id), [phrase.id]);
    equal(searchThreads("brown").total, 2);
    equal(apart.title, "Two");
  });

  test("removed threads and removed replies are not searched", () => {
    setUp();

    const general = category();
    const gone = thread(general.id, "Zebra crossing", "Text");
    const kept = thread(general.id, "Kept", "Text");
    const answer = reply(kept.id, "A giraffe walked by.");

    equal(searchThreads("zebra").total, 1);
    equal(searchThreads("giraffe").total, 1);

    removeThread(gone.id, MOD);
    removeReply(answer.id, MOD);

    equal(searchThreads("zebra").rows, []);
    equal(searchThreads("giraffe").rows, []);
  });

  test("no words find nothing, and the results page", () => {
    setUp();

    const general = category();

    for (let index = 0; index < 5; index++) {
      thread(general.id, `Falcon ${index}`, "Text");
    }

    equal(searchThreads("   "), { total: 0, rows: [] });
    equal(searchThreads("falcon", 1, 2).rows.length, 2);
    equal(searchThreads("falcon", 1, 2).total, 5);
    equal(searchThreads("falcon", 3, 2).rows.length, 1);
    equal(searchThreads("falcon", 4, 2).rows, []);
  });

  test("words with query syntax in them are read as words", () => {
    setUp();
    thread(category().id, "Parser", "a & b | c : d ( e");

    equal(searchThreads("& (zz | :*").total, 0);
    equal(searchThreads("'; drop table x; --").total, 0);
    equal(searchThreads("((( !!! :::").total, 0);
    equal(searchThreads("parser").total, 1);
  });
});
