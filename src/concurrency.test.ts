/** @test tx=false */

import { db, equal, test } from "@elements/app";
import { reorderCategories } from "./categories";

/*
 * This test commits for real, because two moderators who reorder the
 * categories at the same moment are separate requests on separate database
 * connections. Inside a test's own transaction there is one connection and
 * nothing runs in parallel. Every row it commits is a category whose slug
 * starts with "race-", and the test deletes them.
 */

const RACERS = 8;

const CATEGORIES = 6;

/* How many ids that name no category follow each category's id. A call
   skips them, and they make each call long enough to overlap the next. */
const SPACING = 100;

/* Deletes this file's categories. The row counts Postgres plans with are
   read again, so they are those of the table as this file found it. */
function purge(): void {
  db.query`
    delete from communityDiscuss.categories
    where slug like 'race-%'
  `;

  db.query`analyze communityDiscuss.categories`;
}

/* Adds the categories and returns their ids, the first added first. The
   row counts are read as autovacuum reads them on a board in use: with a
   few categories counted, Postgres takes the ids in the order given. */
function addCategories(): string[] {
  const rows = db.query<{ id: string }>`
    insert into communityDiscuss.categories (
      name,
      slug
    )
    select
      'Race ' || n,
      'race-' || n
    from generate_series(1, ${CATEGORIES}::int) as n
    returning id
  `.all();

  db.query`analyze communityDiscuss.categories`;

  return rows.map((row) => row.id);
}

/* The ids of this file's categories, in the order of their positions. */
function listed(): string[] {
  const rows = db.query<{ id: string }>`
    select id
    from communityDiscuss.categories
    where slug like 'race-%'
    order by position
  `.all();

  return rows.map((row) => row.id);
}

/* The ids with ids that name no category after each one. */
function spaced(ids: string[]): string[] {
  return ids.flatMap((id) => [id, ...Array.from({ length: SPACING }, () => crypto.randomUUID())]);
}

/* Reorders the categories and returns the error thrown, or "" for none, so
   one racer's error does not stop the others. */
async function errorOf(ids: string[]): Promise<string> {
  try {
    await reorderCategories(ids);
  } catch (error) {
    return String(error);
  }

  return "";
}

test("categories reordered at the same moment", () => {
  test("two orders that are each other's reverse both commit, and the categories are in one of them", async () => {
    purge();

    try {
      const forward = addCategories();
      const backward = [...forward].reverse();

      // Each call gives every category its position in one statement.
      // Written in the order given, a call that holds the first category
      // and a call that holds the last each wait for the other, and
      // Postgres stops one of them with "deadlock detected".
      const errors = await Promise.all(Array.from({ length: RACERS }, (unused, at) => {
        return errorOf(spaced(at % 2 === 0 ? forward : backward));
      }));

      equal(errors.filter((error) => error !== ""), []);

      const order = listed();

      equal(order[0] === forward[0] ? order : order.reverse(), forward);
    } finally {
      purge();
    }
  });
});
