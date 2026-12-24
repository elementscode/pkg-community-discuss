import { test, assert } from "@elements/app";
import categoriesLoad from "./pages/categories";
import { Categories } from "./pages/categories/template";
import categoryLoad from "./pages/category";
import { Category } from "./pages/category/template";
import discussionsLoad from "./pages/discussions";
import { Discussions } from "./pages/discussions/template";
import searchLoad from "./pages/search";
import { Search } from "./pages/search/template";
import threadLoad from "./pages/thread";
import { Thread } from "./pages/thread/template";
import { LINKS, MOD, RESPONSE, addresses, category, community, request, thread } from "./test-data";

/* A page without the comments the renderer leaves between pieces of text. */
function clean(page: string): string {
  return page.replace(/<!--.*?-->/g, "");
}

/* One category with one thread. The names are not in any template. */
function board() {
  const help = category("Helpdesk", 1);
  const deploy = thread(help.id, "Deploy fails", "The command exits early.");

  return { help, deploy };
}

/* Checks that a page drawn with a null category link names the category
   as text and links to no category page. */
function categoryIsText(without: string): void {
  assert(/<span[^>]*>Helpdesk<\/span>/.test(without), "null draws the category's name as text");
  assert(!addresses(without).some((address) => address.startsWith("/x/cat-")), "null draws no link to a category");
  assert(!addresses(without).includes(""), "no link is empty");
}

/*
 * A link member that is null is a page the app does not have. Each test
 * renders one page twice with the same data: once with the address or the
 * function, and once with null in its place.
 */
test("links an app does not have", () => {
  test("the discussions page with no category, search, categories or sign-in page", () => {
    community(MOD);

    const made = board();
    const data = discussionsLoad(request(), RESPONSE);
    const withLinks = clean(new Discussions({ data, links: LINKS }).toHtml());
    const without = clean(new Discussions({ data, links: { ...LINKS, category: null, search: null, categories: null } }).toHtml());

    assert(addresses(withLinks).includes("/x/cat-helpdesk"), "a function links the category");
    assert(addresses(withLinks).includes("/x/find"), "an address draws the search box");
    assert(addresses(withLinks).includes("/x/groups"), "an address draws the Categories link");

    assert(!addresses(without).includes("/x/find"), "null draws no search box");
    assert(!without.includes("Search threads and replies"), "the search box is not drawn");
    assert(!addresses(without).includes("/x/groups"), "null draws no Categories link");
    assert(addresses(without).includes(`/x/thr-${made.deploy.id}`), "a row still links to its thread");
    assert(addresses(without).includes("/x/start"), "New thread is still drawn");
    categoryIsText(without);

    community(null);

    const visitor = discussionsLoad(request(), RESPONSE);
    const offered = clean(new Discussions({ data: visitor, links: LINKS }).toHtml());
    const notOffered = clean(new Discussions({ data: visitor, links: { ...LINKS, signIn: null } }).toHtml());

    assert(addresses(offered).includes("/x/enter"), "an address draws Sign in to post");
    assert(!addresses(notOffered).includes("/x/enter"), "null draws no link to a sign-in page");
    assert(!notOffered.includes("Sign in to post"), "null draws no Sign in to post button");
  });

  test("the category page with no search or sign-in page", () => {
    community(null);

    const made = board();
    const data = categoryLoad(request({ slug: made.help.slug }), RESPONSE);
    const withLinks = clean(new Category({ data, links: LINKS }).toHtml());
    const without = clean(new Category({ data, links: { ...LINKS, search: null, signIn: null } }).toHtml());

    assert(addresses(withLinks).includes("/x/find"), "an address draws the search box");
    assert(addresses(withLinks).includes("/x/enter"), "an address draws Sign in to post");

    assert(!addresses(without).includes("/x/find"), "null draws no search box");
    assert(!addresses(without).includes("/x/enter"), "null draws no link to a sign-in page");
    assert(addresses(without).includes(`/x/thr-${made.deploy.id}`), "a row still links to its thread");
    assert(addresses(without).includes("/x/cat-helpdesk"), "the tabs are still drawn");
  });

  test("the thread page with no category or sign-in page", () => {
    community(null);

    const made = board();
    const data = threadLoad(request({ id: made.deploy.id }), RESPONSE);
    const withLinks = clean(new Thread({ data, links: LINKS }).toHtml());
    const without = clean(new Thread({ data, links: { ...LINKS, category: null, signIn: null } }).toHtml());

    assert(addresses(withLinks).includes("/x/cat-helpdesk"), "a function links the category");
    assert(addresses(withLinks).includes("/x/enter"), "an address links Sign in");
    assert(withLinks.includes("Sign in</a>"), "Sign in is a link");

    assert(!addresses(without).includes("/x/enter"), "null draws no link to a sign-in page");
    assert(without.includes("<span>Sign in</span>"), "null draws Sign in as text");
    assert(without.includes("to reply."), "the sentence is whole");
    assert(addresses(without).includes("/x/all"), "the link back is still drawn");
    categoryIsText(without);
  });

  test("the search page with no category page", () => {
    community(null);
    board();

    const data = searchLoad(request({}, { q: "deploy" }), RESPONSE);
    const withLinks = clean(new Search({ data, links: LINKS }).toHtml());
    const without = clean(new Search({ data, links: { ...LINKS, category: null } }).toHtml());

    assert(addresses(withLinks).includes("/x/cat-helpdesk"), "a function links the category");
    categoryIsText(without);
  });

  test("the categories page with no category page", () => {
    community(MOD);
    board();

    const data = categoriesLoad(request(), RESPONSE);
    const withLinks = clean(new Categories({ data, links: LINKS }).toHtml());
    const without = clean(new Categories({ data, links: { ...LINKS, category: null } }).toHtml());

    assert(addresses(withLinks).includes("/x/cat-helpdesk"), "a function links the category");
    assert(addresses(without).includes("/x/all"), "the link back is still drawn");
    categoryIsText(without);
  });
});
