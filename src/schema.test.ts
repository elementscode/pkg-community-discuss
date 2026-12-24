import { test, assert, equal, throws, db } from "@elements/app";
import { ReactionKind } from "./models";
import { ADA, BEN, MOD, category, reply, setUp, thread } from "./test-data";

/* Each test writes rows with SQL the functions would refuse, so what is
   checked is the database's own constraint, index or trigger. */

function refused(write: () => unknown, named: string): void {
  const err = throws(write);

  assert(String(err.message).toLowerCase().includes(named.toLowerCase()), `expected ${named}, got ${err}`);
}

/*
 * Each column that holds one of a list of values: the column, its check
 * constraint under the name Postgres stores, which is the migration's name
 * in snake_case, and the TypeScript enum that is the list.
 */
const VALUE_COLUMNS = [
  {
    column: "communityDiscuss.reactions.kind",
    constraint: "reactions_kind_check",
    values: Object.values(ReactionKind) as string[],
  },
];

/*
 * The values each check constraint of the package's tables allows, by the
 * constraint's stored name, in the order the migration lists them. The
 * tables are named in the query, because Elements converts a name written
 * in the SQL and passes a ${} value as it is.
 */
function allowedValues(): Record<string, string[]> {
  const rows = db.query<{ name: string; definition: string }>`
    select
      held.conname as name,
      pg_get_constraintdef(held.oid) as definition
    from pg_constraint as held
    where
      held.contype = 'c'
      and held.conrelid in (
        'communityDiscuss.reactions'::regclass
      )
  `.all();

  const allowed: Record<string, string[]> = {};

  for (const row of rows) {
    allowed[row.name] = [...row.definition.matchAll(/'((?:[^']|'')*)'::text/g)].map((found) => found[1]);
  }

  return allowed;
}

test("schema", () => {
  test("each check constraint allows exactly the values of its TypeScript enum", () => {
    const constraints = allowedValues();

    for (const each of VALUE_COLUMNS) {
      const allowed = constraints[each.constraint] ?? [];
      const where = `${each.column} (${each.constraint})`;

      for (const value of each.values) {
        equal(allowed.includes(value), true, `${where} does not allow "${value}", a value of the enum`);
      }

      for (const value of allowed) {
        equal(each.values.includes(value), true, `${where} allows "${value}", which the enum does not have`);
      }

      equal(allowed, each.values, `${where} lists its values in another order than the enum`);
    }
  });

  test("a category needs a name, a well-formed slug, and a description with text", () => {
    setUp();

    refused(() => db.query`insert into communityDiscuss.categories (name, slug) values ('  ', 'a')`, "categories_name_given");
    refused(() => db.query`insert into communityDiscuss.categories (name, slug) values ('A', 'Not A Slug')`, "categories_slug_form");
    refused(() => db.query`insert into communityDiscuss.categories (name, slug) values ('A', '-a')`, "categories_slug_form");
    refused(
      () => db.query`insert into communityDiscuss.categories (name, slug, description) values ('A', 'a', ' ')`,
      "categories_description_given",
    );
  });

  test("two categories cannot share a slug or a name, whatever its capitals", () => {
    setUp();
    category("General");

    refused(() => db.query`insert into communityDiscuss.categories (name, slug) values ('Other', 'general')`, "categories_slug");
    refused(() => db.query`insert into communityDiscuss.categories (name, slug) values ('GENERAL', 'other')`, "categories_name");
  });

  test("a thread needs a category that exists, and a category with threads cannot be deleted", () => {
    setUp();

    const general = category();

    refused(() => db.query`
      insert into communityDiscuss.threads (
        categoryId,
        authorUserId,
        title,
        body
      ) values (
        uuidGenerateV7(),
        ${ADA},
        'T',
        'B'
      )
    `, "foreign key");

    thread(general.id);

    refused(() => db.query`delete from communityDiscuss.categories where id = ${general.id}`, "foreign key");
  });

  test("a thread needs a title and a body within their lengths", () => {
    setUp();

    const started = thread(category().id);
    const set = (column: "title" | "body", value: string) => {
      return column === "title"
        ? db.query`update communityDiscuss.threads set title = ${value} where id = ${started.id}`
        : db.query`update communityDiscuss.threads set body = ${value} where id = ${started.id}`;
    };

    refused(() => set("title", "  "), "threads_title_given");
    refused(() => set("title", "x".repeat(301)), "threads_title_length");
    refused(() => set("body", " "), "threads_body_given");
    refused(() => set("body", "x".repeat(100001)), "threads_body_length");
  });

  test("a thread's removal has an instant and a person together, and a reason only with them", () => {
    setUp();

    const started = thread(category().id);

    refused(() => db.query`update communityDiscuss.threads set removedAt = now() where id = ${started.id}`, "threads_removed_together");
    refused(
      () => db.query`update communityDiscuss.threads set removedByUserId = ${MOD} where id = ${started.id}`,
      "threads_removed_together",
    );
    refused(
      () => db.query`update communityDiscuss.threads set removedReason = 'Spam' where id = ${started.id}`,
      "threads_reason_needs_removal",
    );
    refused(() => db.query`
      update communityDiscuss.threads
      set
        removedAt = now(),
        removedByUserId = ${MOD},
        removedReason = ' '
      where id = ${started.id}
    `, "threads_reason_given");
  });

  test("a thread's latest activity is not before the thread", () => {
    setUp();

    const started = thread(category().id);

    refused(() => db.query`
      update communityDiscuss.threads
      set lastActivityAt = createdAt - interval '1 second'
      where id = ${started.id}
    `, "threads_activity_after_creation");
  });

  test("a reply needs a body within its length, and its removal is held like a thread's", () => {
    setUp();

    const started = thread(category().id);
    const answer = reply(started.id);

    refused(() => db.query`update communityDiscuss.replies set body = '  ' where id = ${answer.id}`, "replies_body_given");
    refused(
      () => db.query`update communityDiscuss.replies set body = ${"x".repeat(50001)} where id = ${answer.id}`,
      "replies_body_length",
    );
    refused(() => db.query`update communityDiscuss.replies set removedAt = now() where id = ${answer.id}`, "replies_removed_together");
    refused(
      () => db.query`update communityDiscuss.replies set removedReason = 'x' where id = ${answer.id}`,
      "replies_reason_needs_removal",
    );
    refused(() => db.query`
      update communityDiscuss.replies
      set
        removedAt = now(),
        removedByUserId = ${MOD},
        removedReason = ''
      where id = ${answer.id}
    `, "replies_reason_given");
  });

  test("a reply cannot answer itself, a reply of another thread, or a nested reply", () => {
    setUp();

    const general = category();
    const first = thread(general.id, "First");
    const second = thread(general.id, "Second");
    const top = reply(first.id, "Top");
    const nested = reply(first.id, "Nested", top.id);
    const elsewhere = reply(second.id, "Elsewhere");

    refused(() => db.query`update communityDiscuss.replies set parentReplyId = id where id = ${top.id}`, "replies_not_own_parent");
    refused(
      () => db.query`update communityDiscuss.replies set parentReplyId = ${elsewhere.id} where id = ${nested.id}`,
      "replies_parent_in_thread",
    );
    refused(() => db.query`
      insert into communityDiscuss.replies (
        threadId,
        parentReplyId,
        authorUserId,
        body
      ) values (
        ${first.id},
        ${nested.id},
        ${BEN},
        'Too deep'
      )
    `, "repliesOneLevel");
  });

  test("deleting a thread deletes its replies, reactions, followers and reference notices", () => {
    setUp();

    const started = thread(category().id);
    const answer = reply(started.id);

    db.query`
      insert into communityDiscuss.reactions (
        threadId,
        replyId,
        userId,
        kind
      ) values (
        ${started.id},
        ${answer.id},
        ${ADA},
        'heart'
      )
    `;
    db.query`
      insert into communityDiscuss.referenceNotices (
        threadId,
        replyId,
        token
      ) values (
        ${started.id},
        ${answer.id},
        '#1'
      )
    `;
    db.query`delete from communityDiscuss.threads where id = ${started.id}`;

    const left = db.query<{ n: number }>`
      select
        (select count(*) from communityDiscuss.replies)::int
        + (select count(*) from communityDiscuss.reactions)::int
        + (select count(*) from communityDiscuss.subscriptions)::int
        + (select count(*) from communityDiscuss.referenceNotices)::int as n
    `.firstOrThrow();

    equal(left.n, 0);
  });

  test("a reaction is one of the list, once for each person and post, on a reply of its thread", () => {
    setUp();

    const general = category();
    const started = thread(general.id);
    const other = thread(general.id, "Other");
    const elsewhere = reply(other.id);
    const react = (replyId: string | null, kind: string) => db.query`
      insert into communityDiscuss.reactions (
        threadId,
        replyId,
        userId,
        kind
      ) values (
        ${started.id},
        ${replyId}::uuid,
        ${ADA},
        ${kind}
      )
    `;

    react(null, "heart");

    refused(() => react(null, "heart"), "reactions_once");
    refused(() => react(null, "applause"), "reactions_kind_check");
    refused(() => react(elsewhere.id, "heart"), "reactions_reply_in_thread");
  });

  test("a person follows a thread once, and a reference notice is kept once for each post and token", () => {
    setUp();

    const started = thread(category().id);
    const notice = () => db.query`
      insert into communityDiscuss.referenceNotices (
        threadId,
        token
      ) values (
        ${started.id},
        '#7'
      )
    `;

    refused(() => db.query`
      insert into communityDiscuss.subscriptions (
        threadId,
        userId
      ) values (
        ${started.id},
        ${ADA}
      )
    `, "subscriptions_pkey");

    notice();

    refused(notice, "reference_notices_once");
    refused(() => db.query`
      insert into communityDiscuss.referenceNotices (
        threadId,
        token
      ) values (
        ${started.id},
        ' '
      )
    `, "reference_notices_token_given");
  });

  test("the search column follows the title and the body", () => {
    setUp();

    const started = thread(category().id, "Albatross", "Text");
    const matches = (word: string) => !db.query`
      select 1
      from communityDiscuss.threads t
      where
        t.id = ${started.id}
        and t.searchVector @@ plainto_tsquery('english', ${word})
    `.empty();

    equal(matches("albatross"), true);

    db.query`update communityDiscuss.threads set title = 'Pelican' where id = ${started.id}`;

    equal(matches("albatross"), false);
    equal(matches("pelican"), true);
  });
});
