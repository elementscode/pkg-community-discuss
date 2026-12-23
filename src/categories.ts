import { NotFoundError, ValidationError, db, sql } from "@elements/app";
import { Category, CategoryWithCounts, NewCategory, slugify } from "./models";

function categoryColumns() {
  return sql`
    c.id,
    c.createdAt,
    c.name,
    c.slug,
    c.description,
    c.position
  `;
}

/**
 * Every category in its listed order, with the number of its threads that
 * are not removed and the instant of the latest activity in them.
 *
 * @server
 */
export function listCategories(): CategoryWithCounts[] {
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
    order by
      c.position,
      c.name
  `.all();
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
