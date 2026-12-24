import { ForbiddenError, ValidationError, test, assert, equal, throws, db } from "@elements/app";
import { categoryRows, listCategories } from "./categories";
import { Reply, Thread } from "./models";
import { sample, sampleThreadId } from "./sample";
import { SAMPLE_CATEGORIES, SAMPLE_THREADS } from "./sample-content";
import { category, counts, setUp } from "./test-data";
import { countThreads, followers, listReplies, listThreads } from "./threads";

/* Eight invented people, as the ids of an app's users. */
const AUTHORS = [1, 2, 3, 4, 5, 6, 7, 8].map((digit) => {
  return `${String(digit).repeat(8)}-0000-4000-8000-000000000000`;
});

const TODAY = "2026-12-24";

/* The start of TODAY on the server's clock, which every date is counted back from. */
const START = new Date(2026, 11, 24);

/* One row of the sample as it is compared between two runs: everything but the ids. */
interface Written {
  title: string;
  body: string;
  authorUserId: string;
  createdAt: Date;
  lastActivityAt: Date | null;
  flags: string;
}

/* Every thread and then every reply the tables hold, in the order written. */
function written(): Written[] {
  return db.query<Written>`
    select
      t.title,
      t.body,
      t.authorUserId,
      t.createdAt,
      t.lastActivityAt,
      concat(t.pinned, t.locked, t.removedAt is not null, t.removedReason, c.slug) as flags
    from communityDiscuss.threads t
    join communityDiscuss.categories c on c.id = t.categoryId
    union all
    select
      t.title,
      r.body,
      r.authorUserId,
      r.createdAt,
      null,
      concat(r.parentReplyId is not null, r.editedAt is not null, r.removedReason) as flags
    from communityDiscuss.replies r
    join communityDiscuss.threads t on t.id = r.threadId
    order by
      4,
      1,
      2
  `.all();
}

/* The tests are nested in one block so they run one after another: they
   share the hooks that configure() sets. */
test("sample", () => {
  test("it fills an empty forum, and what it wrote adds up", () => {
    const started: Thread[] = [];
    const replied: { reply: Reply; followers: string[] }[] = [];

    setUp(AUTHORS[0], {
      onThreadCreated: (thread) => { started.push(thread); },
      onReplied: (reply, thread, others) => { replied.push({ reply, followers: others }); },
    });

    const wrote = sample({ authors: AUTHORS, today: TODAY });
    const planned = SAMPLE_THREADS.slice(0, 40);
    const tables = counts() as Record<string, number>;

    // The counts it returns are the rows the tables hold.
    equal(wrote.categories, SAMPLE_CATEGORIES.length);
    equal(wrote.threads, 40);
    equal(tables.categories, wrote.categories);
    equal(tables.threads, wrote.threads);
    equal(tables.replies, wrote.replies);
    equal(tables.reactions, wrote.reactions);
    assert(wrote.replies > 60, "the threads have replies");
    assert(wrote.reactions > 20, "the posts have reactions");

    // Each hook was called once for each post, in the order of the dates.
    equal(started.length, wrote.threads);
    equal(replied.length, wrote.replies);

    const instants = [...started.map((thread) => thread.createdAt), ...replied.map((told) => told.reply.createdAt)];

    equal(started.map((thread) => thread.createdAt), [...started.map((thread) => thread.createdAt)].sort((a, b) => a.getTime() - b.getTime()));
    equal(replied.map((told) => told.reply.createdAt), [...replied.map((told) => told.reply.createdAt)].sort((a, b) => a.getTime() - b.getTime()));

    // Nothing is dated on or after today, and the oldest thread is about six months back.
    for (const instant of instants) {
      assert(instant.getTime() < START.getTime(), "a post is dated before today");
    }

    const oldest = (START.getTime() - started[0].createdAt.getTime()) / (24 * 60 * 60 * 1000);

    assert(oldest > 170 && oldest < 185, `the oldest thread is ${oldest} days back`);

    // The forum grows: more threads in the later half of the months than in the earlier.
    const half = START.getTime() - 91 * 24 * 60 * 60 * 1000;

    assert(started.filter((thread) => thread.createdAt.getTime() >= half).length > 24, "most threads are recent");

    // A reply's followers never include its own author.
    for (const told of replied) {
      assert(!told.followers.includes(told.reply.authorUserId), "a reply is not reported to its author");
    }

    assert(replied.filter((told) => told.followers.length > 0).length > 60, "most replies are reported to a follower");

    // The lists agree with the rows: counts, latest activity and who follows.
    const everything = listThreads({ includeRemoved: true, pageSize: 100 });

    equal(everything.length, 40);
    equal(countThreads(), 39);

    let total = 0;

    for (const summary of everything) {
      const replies = listReplies(summary.id);
      const shown = replies.filter((reply) => reply.removedAt === null);
      const last = replies.length === 0 ? summary.createdAt : replies[replies.length - 1].createdAt;

      equal(summary.replyCount, shown.length);
      equal(summary.lastActivityAt, last);

      for (const reply of replies) {
        assert(reply.createdAt.getTime() > summary.createdAt.getTime(), "a reply comes after its thread");
        assert(followers(summary.id).includes(reply.authorUserId), "a replier follows the thread");
      }

      total += replies.length;
    }

    equal(total, wrote.replies);

    const inUse = listCategories(true);

    equal(inUse.reduce((sum, held) => sum + held.threadCount, 0), 39);

    for (const held of inUse) {
      assert(held.threadCount > 0, `${held.name} has threads`);
    }

    // Every state a page shows is there.
    equal(everything.filter((summary) => summary.pinned).map((summary) => summary.title), [
      "Welcome to the community",
      "Community guidelines",
    ]);

    equal(everything.filter((summary) => summary.locked).length, planned.filter((thread) => thread.locked).length);
    assert(everything.filter((summary) => summary.locked).length >= 2, "some threads are locked");
    equal(everything.filter((summary) => summary.removedAt !== null).length, 1);
    assert(everything.filter((summary) => summary.replyCount === 0).length >= 3, "some threads have no reply");
    equal(tables.removedReplies, 1);
    equal(tables.editedReplies, 1);
    equal(categoryRows().filter((row) => row.archived).map((row) => row.name), ["Early Access"]);

    // The writers are the app's users, and all eight wrote something.
    equal(new Set(everything.map((summary) => summary.authorUserId)).size, AUTHORS.length);
  });

  test("a second call writes nothing, and a call for more threads adds only the new ones", () => {
    setUp(AUTHORS[0]);

    const first = sample({ authors: AUTHORS, threads: 12, today: TODAY });
    const before = counts();
    const told: string[] = [];

    setUp(AUTHORS[0], {
      onThreadCreated: (thread) => { told.push(thread.title); },
      onReplied: (reply) => { told.push(reply.body); },
    });

    equal(first.threads, 12);
    equal(sample({ authors: AUTHORS, threads: 12, today: TODAY }), { categories: 0, threads: 0, replies: 0, reactions: 0 });

    // A later day does not make the same threads new ones.
    equal(sample({ authors: AUTHORS, threads: 12, today: "2027-01-15" }), { categories: 0, threads: 0, replies: 0, reactions: 0 });
    equal(counts(), before);
    equal(told, []);

    const more = sample({ authors: AUTHORS, threads: 14, today: TODAY });

    equal(more.categories, 0);
    equal(more.threads, 2);
    equal(told.slice(0, 1), [SAMPLE_THREADS[12].title]);
    equal(countThreads({ includeRemoved: true }), 14);
  });

  test("the same options write the same forum", () => {
    setUp(AUTHORS[0]);

    const wrote = sample({ authors: AUTHORS, today: TODAY, months: 3, threads: 30 });
    const rows = written();

    db.query`delete from communityDiscuss.threads`;
    db.query`delete from communityDiscuss.categories`;

    equal(sample({ authors: AUTHORS, today: TODAY, months: 3, threads: 30 }), wrote);
    equal(written(), rows);
    equal(rows.length, wrote.threads + wrote.replies);

    // Another day moves every date by the days between the two.
    db.query`delete from communityDiscuss.threads`;
    db.query`delete from communityDiscuss.categories`;

    sample({ authors: AUTHORS, today: "2026-12-14", months: 3, threads: 30 });

    const earlier = written();

    equal(earlier.map((row) => row.body), rows.map((row) => row.body));
    equal(earlier.map((row) => row.createdAt.getTime() + 10 * 24 * 60 * 60 * 1000), rows.map((row) => row.createdAt.getTime()));
  });

  test("it keeps the categories an app has, and shares the posts among the authors given", () => {
    setUp(AUTHORS[0]);

    const support = category("Support", 1);
    const wrote = sample({ authors: AUTHORS.slice(0, 2), threads: 8, today: TODAY });

    equal(wrote.categories, 0);
    equal(wrote.threads, 8);
    equal(listCategories(true).map((held) => held.name), ["Support"]);
    equal(countThreads({ categoryId: support.id, includeRemoved: true }), 8);

    const authors = new Set(listThreads({ includeRemoved: true }).map((summary) => summary.authorUserId));

    equal([...authors].sort(), AUTHORS.slice(0, 2));
  });

  test("it asks for at most the threads it has, and for none writes nothing", () => {
    setUp(AUTHORS[0]);

    equal(sample({ authors: AUTHORS, threads: 0, today: TODAY }), { categories: 0, threads: 0, replies: 0, reactions: 0 });
    equal(sample({ authors: AUTHORS, threads: 500, today: TODAY }).threads, SAMPLE_THREADS.length);
    equal(sampleThreadId(45), "5a3b1e00-0000-4000-8000-00000000002d");
  });

  test("it refuses on a deploy machine, with no author and for a day it cannot read", () => {
    setUp(AUTHORS[0]);

    const before = counts();

    // Elements marks a deploy machine in the environment.
    const machine = process.env.ELEMENTS_DEPLOY_MACHINE;

    process.env.ELEMENTS_DEPLOY_MACHINE = "1";

    try {
      assert(throws(() => sample({ authors: AUTHORS, today: TODAY })) instanceof ForbiddenError);
    } finally {
      if (machine === undefined) {
        delete process.env.ELEMENTS_DEPLOY_MACHINE;
      } else {
        process.env.ELEMENTS_DEPLOY_MACHINE = machine;
      }
    }

    assert(throws(() => sample({ authors: [], today: TODAY })) instanceof ValidationError);
    assert(throws(() => sample({ authors: AUTHORS, today: "24 Dec 2026" })) instanceof ValidationError);
    equal(counts(), before);
  });

  test("a hook that throws leaves nothing of the sample", () => {
    let seen = 0;

    setUp(AUTHORS[0], {
      onReplied: () => {
        seen += 1;

        if (seen === 5) {
          throw new Error("the ledger is closed");
        }
      },
    });

    const before = counts();

    assert(throws(() => sample({ authors: AUTHORS, today: TODAY })) instanceof Error);
    equal(counts(), before);
  });

  test("the sample's text is varied and names no reference", () => {
    const titles = SAMPLE_THREADS.map((thread) => thread.title);

    equal(new Set(titles).size, titles.length);
    equal(SAMPLE_THREADS.length, 46);

    for (const thread of SAMPLE_THREADS) {
      assert(SAMPLE_CATEGORIES.some((held) => held.slug === thread.category), `${thread.title} is in a sample category`);
      assert(!/#\d/.test(JSON.stringify(thread)), `${thread.title} has no token such as #12`);
    }
  });
});
