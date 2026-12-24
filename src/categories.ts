import { NotFoundError, ValidationError, db, sql } from "@elements/app";
import { Category, CategoryRow, CategoryWithCounts, NewCategory, slugify } from "./models";

function categoryColumns() {
  return sql`
    c.id,
    c.createdAt,
    c.name,
    c.slug,
    c.description,
    c.position,
    c.archivedAt
  `;
}

/**
 * The categories in their listed order, with the number of each one's
 * threads that are not removed and the instant of the latest activity in
 * them. Archived categories are left out unless includeArchived is true.
 *
 * @server
 */
export function listCategories(includeArchived: boolean = false): CategoryWithCounts[] {
  return db.query<CategoryWithCounts>`
    select
      ${categoryColumns()},
      (
        select count(*)::int
        from communityDiscuss.threads t
        where
          t.categoryId = c.id
          and t.removedAt is null
      ) as threadCount,
      (
        select max(t.lastActivityAt)
        from communityDiscuss.threads t
        where
          t.categoryId = c.id
          and t.removedAt is null
      ) as lastActivityAt
    from communityDiscuss.categories c
    where
      ${includeArchived}::boolean
      or c.archivedAt is null
    order by
      c.position,
      c.name,
      c.id
  `.all();
}

/**
 * Every category, archived ones included, as the categories page lists them.
 *
 * @server
 */
export function categoryRows(): CategoryRow[] {
  return listCategories(true).map((category) => {
    return {
      id: category.id,
      name: category.name,
      slug: category.slug,
      description: category.description,
      archived: category.archivedAt !== null,
      threadCount: category.threadCount,
    };
  });
}

/**
 * The category with an id. Throws a NotFoundError when there is none.
 *
 * @server
 */
export function findCategory(id: string): Category {
  const found = db.query<Category>`
    select ${categoryColumns()}
    from communityDiscuss.categories c
    where c.id::text = ${id}
  `.first();

  if (!found) {
    throw new NotFoundError("No category has that id.");
  }

  return found;
}

/**
 * The category with a slug. Throws a NotFoundError when there is none.
 *
 * @server
 */
export function findCategoryBySlug(slug: string): Category {
  const found = db.query<Category>`
    select ${categoryColumns()}
    from communityDiscuss.categories c
    where c.slug = ${slug}
  `.first();

  if (!found) {
    throw new NotFoundError("No category has that address.");
  }

  return found;
}

/* The description as stored: null when it is left out or blank. */
function descriptionOf(description: string | null | undefined): string | null {
  const trimmed = (description ?? "").trim();

  return trimmed === "" ? null : trimmed;
}

/**
 * Adds a category, or with an id changes it, with no access check. An app
 * calls it from a seed or a job. The slug is made from the name when it is
 * left out. A name or a slug another category has is refused.
 *
 * @server
 */
export function recordCategory(input: NewCategory): Category {
  const name = input.name.trim();
  const slug = slugify(input.slug ?? name);

  if (name === "") {
    throw new ValidationError("Give the category a name.");
  }

  if (slug === "") {
    throw new ValidationError("A category's address needs a letter or a number.");
  }

  return db.tx(() => {
    const taken = db.query<{ id: string }>`
      select c.id
      from communityDiscuss.categories c
      where
        (c.slug = ${slug} or lower(c.name) = lower(${name}))
        and c.id::text <> ${input.id ?? ""}
      limit 1
    `;

    if (!taken.empty()) {
      throw new ValidationError("Another category has that name.");
    }

    if (input.id === undefined) {
      return db.query<Category>`
        insert into communityDiscuss.categories as c (
          name,
          slug,
          description,
          position
        ) values (
          ${name},
          ${slug},
          ${descriptionOf(input.description)}::text,
          ${input.position ?? 0}
        )
        returning ${categoryColumns()}
      `.firstOrThrow();
    }

    const stored = findCategory(input.id);

    return db.query<Category>`
      update communityDiscuss.categories c
      set
        name = ${name},
        slug = ${slug},
        description = ${input.description === undefined ? stored.description : descriptionOf(input.description)}::text,
        position = ${input.position ?? stored.position}
      where c.id = ${stored.id}
      returning ${categoryColumns()}
    `.firstOrThrow();
  });
}

/**
 * Archives a category, or with false puts it back in use, with no access
 * check. An archived category keeps its threads and its page, takes no new
 * thread, and is left out of the tabs and of the new thread page.
 *
 * @server
 */
export function setCategoryArchived(id: string, archived: boolean): Category {
  return db.query<Category>`
    update communityDiscuss.categories c
    set archivedAt = case when ${archived}::boolean then coalesce(c.archivedAt, now()) else null end
    where c.id = ${findCategory(id).id}
    returning ${categoryColumns()}
  `.firstOrThrow();
}

/**
 * Lists the categories in the order of the ids given, with no access check:
 * the first id gets position 1, the second position 2. A category whose id
 * is not given keeps its position.
 *
 * @server
 */
export function reorderCategories(ids: string[]): void {
  // The update's row locks are taken in id order, by the inner select,
  // whatever order the ids were given in. Taken in the order given, two
  // calls with the same categories in different orders would each wait for
  // the other, and Postgres would stop one with "deadlock detected".
  db.query`
    update communityDiscuss.categories c
    set position = wanted.place
    from (
      select
        held.id,
        given.place
      from unnest(${ids}::text[]) with ordinality as given (id, place)
      join communityDiscuss.categories held on held.id::text = given.id
      order by held.id
      for no key update of held
    ) wanted
    where c.id = wanted.id
  `;
}

/**
 * Deletes a category that has no threads, with no access check. A category
 * with threads is refused: move or delete its threads first.
 *
 * @server
 */
export function deleteCategory(id: string): void {
  const category = findCategory(id);

  db.tx(() => {
    const used = db.query<{ id: string }>`
      select t.id
      from communityDiscuss.threads t
      where t.categoryId = ${category.id}
      limit 1
    `;

    if (!used.empty()) {
      throw new ValidationError("A category with threads cannot be deleted.");
    }

    db.query`
      delete from communityDiscuss.categories
      where id = ${category.id}
    `;
  });
}
