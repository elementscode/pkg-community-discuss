import { NotFoundError, ValidationError, test, assert, equal, throws } from "@elements/app";
import { deleteCategory, findCategory, findCategoryBySlug, listCategories, recordCategory } from "./categories";
import { removeThread } from "./threads";
import { ADA, NO_ID, category, reply, setUp, thread } from "./test-data";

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
});
