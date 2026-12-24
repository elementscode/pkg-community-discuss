import { ForbiddenError, ValidationError, db, isDeployMachine } from "@elements/app";
import { listCategories, recordCategory, setCategoryArchived } from "./categories";
import { ReactionKind } from "./models";
import { toggleReaction } from "./reactions";
import { SAMPLE_CATEGORIES, SAMPLE_THREADS, SampleReply, SampleThread } from "./sample-content";
import { removeReply, removeThread, setLocked, setPinned, updateReply, writeReply, writeThread } from "./threads";

/** What `sample` writes. Every option but `authors` has a default. */
export interface SampleOptions {
  /**
   * The ids of the app's users who write the posts. The first one writes
   * for the team: the announcements and most answers, and it pins, locks
   * and removes. Eight or more give every writer of the sample a person of
   * their own, and fewer share the posts among them.
   */
  authors: string[];

  /** How many threads, the oldest first. 40 when left out, and at most 46. */
  threads?: number;

  /** How many months back the oldest thread is. 6 when left out. */
  months?: number;

  /**
   * The day the forum is shown on, such as "2026-12-24". Every date is
   * counted back from the start of it. The server's local day when left out.
   */
  today?: string;
}

/** How many rows a call of `sample` wrote. */
export interface SampleCounts {
  categories: number;
  threads: number;
  replies: number;
  reactions: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

const MINUTE_MS = 60 * 1000;

/* How many writers the sample's text has. */
const WRITERS = 8;

/* The reactions the sample leaves, in turn. */
const KINDS = [ReactionKind.ThumbsUp, ReactionKind.Heart, ReactionKind.Rocket, ReactionKind.Hooray, ReactionKind.Eyes];

/* What happens at one instant of the sample's history. */
enum StepKind {
  /* A thread is started. */
  Thread,

  /* A reply is added. */
  Reply,

  /* After a thread's last post: reactions, then pin, lock and removals. */
  Finish,
}

interface Step {
  kind: StepKind;
  at: Date;

  /* The place of the step in its thread, which orders two steps of one instant. */
  seq: number;

  /* The index of the thread in SAMPLE_THREADS. */
  index: number;

  /* The reply a Reply step adds, its key, and the key of the reply it answers. */
  reply: SampleReply | null;
  key: string;
  parentKey: string | null;
}

/**
 * The id of a sample thread: the same for the same index on every run. A
 * thread that has it was written by `sample`, so a second run leaves it.
 */
export function sampleThreadId(index: number): string {
  return `5a3b1e00-0000-4000-8000-${index.toString(16).padStart(12, "0")}`;
}

/* A number from 0 to 9972 that depends only on its two arguments. It varies
   the hours and the gaps, and it is the same on every run. */
function spread(a: number, b: number): number {
  return ((a + 1) * 7919 + (b + 1) * 104729) % 9973;
}

/* Midnight, on the server's clock, at the start of a day such as "2026-12-24". */
function startOf(day: string | undefined): Date {
  if (day === undefined) {
    const now = new Date();

    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }

  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);

  if (!parts) {
    throw new ValidationError("A day is written as 2026-12-24.");
  }

  return new Date(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]));
}

/* A whole number of at least `least`, or the default when none was given. */
function whole(value: number | undefined, fallback: number, least: number): number {
  if (value === undefined || !Number.isFinite(value)) {
    return fallback;
  }

  return Math.max(least, Math.floor(value));
}

/*
 * When thread `place` of `count` was started. The threads are spread over
 * `days` days and come closer together toward today, as a forum that grows
 * does. Each is started between 09:00 and 22:00 of its day, and the newest
 * on the day before `start`, so nothing is dated in the future.
 */
function startedAt(place: number, count: number, days: number, start: Date): Date {
  const daysAgo = Math.floor(days * Math.pow(1 - (place + 0.5) / count, 1.6));
  const minutes = 120 + (spread(place, 0) % 780);

  return new Date(start.getTime() - daysAgo * DAY_MS - minutes * MINUTE_MS);
}

/* The replies of a thread in the order they were written: each reply, then its answers. */
function inOrder(replies: SampleReply[], parentKey: string | null, prefix: string): Step[] {
  const steps: Step[] = [];

  replies.forEach((reply, at) => {
    const key = `${prefix}${at}`;

    steps.push({ kind: StepKind.Reply, at: new Date(0), seq: 0, index: 0, reply, key, parentKey });
    steps.push(...inOrder(reply.answers ?? [], key, `${key}.`));
  });

  return steps;
}

/*
 * The steps of one thread, each with its instant. The first reply comes
 * within ten hours of the thread and each later one within forty hours of
 * the one before, plus the days its `later` names. A step that would fall
 * after `start` is moved back to the minutes before it, in the same order.
 */
function stepsOf(index: number, started: Date, start: Date): Step[] {
  const planned: SampleThread = SAMPLE_THREADS[index];
  const replies = inOrder(planned.replies, null, `${index}:`);
  const total = replies.length + 1;

  const steps: Step[] = [
    { kind: StepKind.Thread, at: started, seq: 0, index, reply: null, key: "", parentKey: null },
  ];

  let time = started.getTime();

  replies.forEach((step, at) => {
    const seq = at + 1;
    const gap = 20 + (spread(index, seq) % (seq === 1 ? 580 : 2380));

    time += gap * MINUTE_MS + (step.reply?.later ?? 0) * DAY_MS;
    time = Math.min(time, start.getTime() - (total - seq) * MINUTE_MS);

    steps.push({ ...step, at: new Date(time), seq, index });
  });

  steps.push({ kind: StepKind.Finish, at: new Date(time), seq: total, index, reply: null, key: "", parentKey: null });

  return steps;
}

/* The ids of the sample threads the database already holds. */
function heldThreads(ids: string[]): Set<string> {
  const rows = db.query<{ id: string }>`
    select t.id::text as id
    from communityDiscuss.threads t
    where t.id::text = any(${ids}::text[])
  `.all();

  return new Set(rows.map((row) => row.id));
}

/* Adds the sample's categories to a forum with none. Returns how many it added. */
function writeCategories(): number {
  if (listCategories(true).length > 0) {
    return 0;
  }

  for (let position = 0; position < SAMPLE_CATEGORIES.length; position++) {
    const planned = SAMPLE_CATEGORIES[position];

    recordCategory({
      name: planned.name,
      slug: planned.slug,
      description: planned.description,
      position: position + 1,
    });
  }

  return SAMPLE_CATEGORIES.length;
}

/* Leaves a reaction, and returns 1 when it is now on the post. */
function reactOnce(threadId: string, replyId: string | null, userId: string, kind: ReactionKind, left: Set<string>): number {
  const key = `${replyId ?? ""}:${userId}:${kind}`;

  if (left.has(key)) {
    return 0;
  }

  left.add(key);

  return toggleReaction(threadId, replyId, userId, kind) ? 1 : 0;
}

/**
 * Fills a new forum with a believable history, for development: the
 * categories when the app has none, then threads spread over the last
 * months with their replies, some pinned, locked or removed, some with no
 * reply, and reactions. The text is a fixed list in the package and the
 * dates are counted back from `today`, so the same options write the same
 * forum.
 *
 * Every post is written by the functions a real post goes through, in the
 * order of its date, so `onThreadCreated` and `onReplied` are called for
 * each one, as they would have been. All of it is one transaction.
 *
 * A sample thread has an id of its own, so a second call adds nothing and
 * returns zeros, and a call with more threads adds only the new ones. It
 * throws a ForbiddenError on a deploy machine.
 *
 * @server
 */
export function sample(options: SampleOptions): SampleCounts {
  if (isDeployMachine()) {
    throw new ForbiddenError();
  }

  const authors = options.authors;

  if (authors.length === 0) {
    throw new ValidationError("Give the sample at least one author.");
  }

  const start = startOf(options.today);
  const count = Math.min(whole(options.threads, 40, 0), SAMPLE_THREADS.length);
  const days = Math.round(whole(options.months, 6, 1) * 30.4);
  const writer = (by: number) => authors[by % authors.length];
  const counts: SampleCounts = { categories: 0, threads: 0, replies: 0, reactions: 0 };

  return db.tx(() => {
    const ids = SAMPLE_THREADS.slice(0, count).map((planned, index) => sampleThreadId(index));
    const held = heldThreads(ids);
    const steps: Step[] = [];

    for (let index = 0; index < count; index++) {
      if (!held.has(ids[index])) {
        steps.push(...stepsOf(index, startedAt(index, count, days, start), start));
      }
    }

    if (steps.length === 0) {
      return counts;
    }

    counts.categories = writeCategories();

    const categories = listCategories();

    if (categories.length === 0) {
      return counts;
    }

    steps.sort((a, b) => a.at.getTime() - b.at.getTime() || a.index - b.index || a.seq - b.seq);

    // The id of each reply written, by its key, and the reactions left.
    const replyIds = new Map<string, string>();
    const left = new Set<string>();

    for (const step of steps) {
      const planned = SAMPLE_THREADS[step.index];
      const threadId = ids[step.index];

      switch (step.kind) {
        case StepKind.Thread: {
          const category = categories.find((one) => one.slug === planned.category)
            ?? categories[step.index % categories.length];

          writeThread(
            { categoryId: category.id, authorUserId: writer(planned.by), title: planned.title, body: planned.body },
            { id: threadId, at: step.at },
          );

          counts.threads += 1;

          break;
        }

        case StepKind.Reply: {
          const reply = writeReply(
            {
              threadId,
              parentReplyId: step.parentKey === null ? null : replyIds.get(step.parentKey),
              authorUserId: writer(step.reply!.by),
              body: step.reply!.body,
            },
            step.at,
          );

          replyIds.set(step.key, reply.id);
          counts.replies += 1;

          break;
        }

        case StepKind.Finish: {
          const author = writer(planned.by);
          const first = planned.replies[0];

          // Up to three other people react to the thread, and on every other
          // thread its author thanks the first reply.
          for (let fan = 0; fan < spread(step.index, 7) % 4; fan++) {
            const userId = writer((step.index * 3 + fan * 2 + 1) % WRITERS);

            if (userId !== author) {
              counts.reactions += reactOnce(threadId, null, userId, KINDS[(step.index + fan) % KINDS.length], left);
            }
          }

          if (first && step.index % 2 === 0 && writer(first.by) !== author) {
            counts.reactions += reactOnce(threadId, replyIds.get(`${step.index}:0`)!, author, ReactionKind.ThumbsUp, left);
          }

          for (const replied of inOrder(planned.replies, null, `${step.index}:`)) {
            const replyId = replyIds.get(replied.key)!;

            if (replied.reply!.edit !== undefined) {
              updateReply(replyId, replied.reply!.edit, writer(replied.reply!.by));
            }

            if (replied.reply!.removed !== undefined) {
              removeReply(replyId, writer(0), replied.reply!.removed);
            }
          }

          if (planned.pinned) {
            setPinned(threadId, true);
          }

          if (planned.locked) {
            setLocked(threadId, true);
          }

          if (planned.removed !== undefined) {
            removeThread(threadId, writer(0), planned.removed);
          }

          break;
        }
      }
    }

    // An archived category is archived once its threads are in it.
    if (counts.categories > 0) {
      for (const planned of SAMPLE_CATEGORIES) {
        const category = categories.find((one) => one.slug === planned.slug);

        if (planned.archived && category) {
          setCategoryArchived(category.id, true);
        }
      }
    }

    return counts;
  });
}
