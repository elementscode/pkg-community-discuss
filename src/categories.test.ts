import { ForbiddenError, NotFoundError, ValidationError, test, assert, equal, throws } from "@elements/app";
import {
  categoryRows,
  deleteCategory,
  findCategory,
  findCategoryBySlug,
  listCategories,
  recordCategory,
  reorderCategories,
  setCategoryArchived,
} from "./categories";
import categoriesLoad from "./pages/categories";
import { Categories } from "./pages/categories/template";
import { archiveCategory, moveCategory, refreshCategories } from "./rpc";
import { findThread, removeThread } from "./threads";
import { ADA, MOD, NO_ID, RESPONSE, category, community, reply, request, setUp, thread } from "./test-data";

test("categories", () => {
  test("recordCategory adds a category with a slug made from its name", () => {
    setUp();

    const added = recordCategory({ name: " Show and Tell ", description: " What you made. ", position: 2 });

    equal(added.name, "Show and Tell");
    equal(added.slug, "show-and-tell");
    equal(added.description, "What you made.");
    equal(added.position, 2);
    equal(findCategory(added.id), added);
    equal(findCategoryBySlug("show-and-tell"), added);
  });

  test("a blank description is stored as null", () => {
    setUp();

    equal(recordCategory({ name: "Help", description: "   " }).description, null);
    equal(recordCategory({ name: "Ideas" }).description, null);
  });

  test("recordCategory with an id changes the category and keeps what is left out", () => {
    setUp();

    const added = recordCategory({ name: "Help", description: "Ask here.", position: 3 });
    const changed = recordCategory({ id: added.id, name: "Questions" });

    equal(changed.id, added.id);
    equal(changed.name, "Questions");
    equal(changed.slug, "questions");
    equal(changed.description, "Ask here.");
    equal(changed.position, 3);
    equal(recordCategory({ id: added.id, name: "Questions", description: null }).description, null);
  });

  test("a blank name, a name with no letter or number, and a name another category has are refused", () => {
    setUp();
    category("General");

    assert(throws(() => recordCategory({ name: "  " })) instanceof ValidationError);
    assert(throws(() => recordCategory({ name: "!!!" })) instanceof ValidationError);
    assert(throws(() => recordCategory({ name: "general" })) instanceof ValidationError);
    assert(throws(() => recordCategory({ name: "Other", slug: "general" })) instanceof ValidationError);
    equal(listCategories().length, 1);
  });

  test("a category can be saved again under its own name", () => {
    setUp();

    const general = category("General");

    equal(recordCategory({ id: general.id, name: "General", position: 5 }).position, 5);
  });

  test("listCategories orders by position then name and counts the threads that are not removed", () => {
    setUp();

    const help = category("Help", 2);
    const ideas = category("Ideas", 1);
    const announcements = category("Announcements", 2);
    const kept = thread(help.id);
    const removed = thread(help.id, "Spam");

    reply(kept.id);
    removeThread(removed.id, ADA);

    const listed = listCategories();

    equal(listed.map((each) => each.name), ["Ideas", "Announcements", "Help"]);
    equal(listed.map((each) => each.threadCount), [0, 0, 1]);
    equal(listed[0].lastActivityAt, null);
    assert(listed[2].lastActivityAt instanceof Date, "a category with a thread has its latest activity");
    equal(ideas.position, 1);
    equal(announcements.position, 2);
  });

  test("findCategory and findCategoryBySlug throw NotFoundError for a category that does not exist", () => {
    setUp();

    assert(throws(() => findCategory(NO_ID)) instanceof NotFoundError);
    assert(throws(() => findCategory("not an id")) instanceof NotFoundError);
    assert(throws(() => findCategoryBySlug("nothing")) instanceof NotFoundError);
  });

  test("deleteCategory deletes an empty category and refuses one with threads", () => {
    setUp();

    const empty = category("Empty");
    const used = category("Used");

    thread(used.id);
    deleteCategory(empty.id);

    assert(throws(() => findCategory(empty.id)) instanceof NotFoundError);
    assert(throws(() => deleteCategory(used.id)) instanceof ValidationError);
    equal(findCategory(used.id).name, "Used");
  });

  test("an archived category keeps its threads, takes no new one, and is listed only when asked for", () => {
    setUp();

    const help = category("Help", 1);
    const old = category("Old", 2);
    const kept = thread(old.id, "Kept");
    const archived = setCategoryArchived(old.id, true);

    assert(archived.archivedAt instanceof Date, "the category has the instant it was archived");
    equal(setCategoryArchived(old.id, true).archivedAt, archived.archivedAt);
    equal(listCategories().map((each) => each.name), ["Help"]);
    equal(listCategories(true).map((each) => each.name), ["Help", "Old"]);
    equal(categoryRows().map((each) => each.archived), [false, true]);
    assert(throws(() => thread(old.id, "New")) instanceof ValidationError);
    equal(findThread(kept.id).categoryId, old.id);
    equal(findCategoryBySlug("old").id, old.id);
    equal(setCategoryArchived(old.id, false).archivedAt, null);
    equal(thread(old.id, "New").categoryId, old.id);
    equal(help.archivedAt, null);
    assert(throws(() => setCategoryArchived(NO_ID, true)) instanceof NotFoundError);
  });

  test("reorderCategories lists the categories in the order of the ids given", () => {
    setUp();

    const a = category("Alpha");
    const b = category("Beta");
    const c = category("Gamma");

    reorderCategories([c.id, a.id, b.id]);

    equal(listCategories().map((each) => each.name), ["Gamma", "Alpha", "Beta"]);
    equal(listCategories().map((each) => each.position), [1, 2, 3]);

    reorderCategories([b.id, NO_ID]);

    // Beta now shares position 1 with Gamma, and the name orders the two.
    equal(listCategories().map((each) => each.name), ["Beta", "Gamma", "Alpha"]);
  });

  test("moveCategory moves a category one place and leaves one at the end of the list where it is", () => {
    community(MOD);

    const a = category("Alpha");
    const b = category("Beta");
    const c = category("Gamma");

    equal(moveCategory(c.id, -1).map((each) => each.name), ["Alpha", "Gamma", "Beta"]);
    equal(moveCategory(a.id, 1).map((each) => each.name), ["Gamma", "Alpha", "Beta"]);
    equal(moveCategory(b.id, 1).map((each) => each.name), ["Gamma", "Alpha", "Beta"]);
    equal(moveCategory(c.id, -1).map((each) => each.name), ["Gamma", "Alpha", "Beta"]);
    equal(archiveCategory(a.id, true).map((each) => each.archived), [false, true, false]);
    equal(refreshCategories().map((each) => each.id), [c.id, a.id, b.id]);
    assert(throws(() => moveCategory(NO_ID, 1)) instanceof NotFoundError);
  });

  test("the categories page lists every category for a moderator and its links start with the path", () => {
    community(MOD);

    const help = category("Help", 1);
    const old = category("Old", 2);

    thread(help.id);
    setCategoryArchived(old.id, true);

    const data = categoriesLoad(request(), RESPONSE);

    equal(data.title, "Categories");
    equal(data.path, "/d");
    equal(data.categories, [
      { id: help.id, name: "Help", slug: "help", description: null, archived: false, threadCount: 1 },
      { id: old.id, name: "Old", slug: "old", description: null, archived: true, threadCount: 0 },
    ]);

    const page = new Categories({ data }).toHtml();
    const hrefs = [...page.matchAll(/href=['"]([^'"]*)['"]/g)].map((match) => match[1]);

    assert(page.includes("Categories</h1>"), "the page has its heading");
    assert(page.includes("Archived"), "the archived category is marked");
    assert(page.includes("Restore") && page.includes("Archive"), "each row has its archive button");
    assert(hrefs.includes("/d/c/help"), "a row links to its category");
    assert(hrefs.every((href) => href === "/d" || href.startsWith("/d/")), "every link starts with the path");

    community(ADA);

    assert(throws(() => categoriesLoad(request(), RESPONSE)) instanceof ForbiddenError);
  });

  test("the categories page with no category says so", () => {
    community(MOD);

    const page = new Categories({ data: categoriesLoad(request(), RESPONSE) }).toHtml();

    assert(page.includes("No categories yet"), "the page says there is no category");
  });
});
