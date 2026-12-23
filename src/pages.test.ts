import { AuthError, NotFoundError, test, assert, equal, throws, db } from "@elements/app";
import { ReactionKind, pageQuery, replyFragment } from "./models";
import categoryLoad from "./pages/category";
import { Category } from "./pages/category/template";
import discussionsLoad from "./pages/discussions";
import { Discussions } from "./pages/discussions/template";
import newThreadLoad from "./pages/new-thread";
import { NewThread } from "./pages/new-thread/template";
import searchLoad from "./pages/search";
import { Search } from "./pages/search/template";
import threadLoad from "./pages/thread";
import { Thread } from "./pages/thread/template";
import { toggleReaction } from "./reactions";
import { recordReply, removeReply, removeThread, setLocked, setPinned, updateReply } from "./threads";
import {
  ADA,
  BEN,
  LINKS,
  MOD,
  NO_ID,
  RESPONSE,
  addresses,
  age,
  category,
  community,
  fromLinks,
  reply,
  request,
  setUp,
  thread,
} from "./test-data";

/* Checks that every link and form action of a page is one the app passed
   in links, or a query or a fragment of the page the browser is on. */
function everyLinkIsFromLinks(page: string): void {
  const all = addresses(page);

  assert(all.length > 0, "the page has links");

  for (const address of all) {
    assert(fromLinks(address), `${address} is not from the page's links`);
  }
}

/* Two categories and three threads, one pinned and one with replies. */
function board() {
  const general = category("General", 1);
  const help = recordedHelp();
  const welcome = thread(general.id, "Welcome", "Read this first.");
  const deploy = thread(help.id, "Deploy fails", "The command exits early.");
  const colors = thread(general.id, "Theme colors", "Picking an accent.");

  age(welcome.id, 300);
  age(deploy.id, 200);
  age(colors.id, 100);
  setPinned(welcome.id, true);

  const top = reply(deploy.id, "Check the logs first.");
  const nested = recordReply({ threadId: deploy.id, authorUserId: MOD, body: "They are under /var/log.", parentReplyId: top.id });

  // The two replies were added in one transaction, at one instant. The
  // second is moved a second later, as it would be in an app.
  db.query`
    update communityDiscuss.replies
    set createdAt = createdAt + interval '1 second'
    where id = ${nested.id}
  `;
  db.query`
    update communityDiscuss.threads
    set lastActivityAt = lastActivityAt + interval '1 second'
    where id = ${deploy.id}
  `;

  return { general, help, welcome, deploy, colors, top, nested };
}

/* The first page of the discussions page as HTML, for whoever is configured. */
function discussionsPage(): string {
  return new Discussions({ data: discussionsLoad(request(), RESPONSE), links: LINKS }).toHtml().replace(MARKERS, "");
}

function recordedHelp() {
  return category("Help", 2);
}

/* Text a hostile person might post, in every place a page shows text. */
const HOSTILE = [
  "<script>alert('xss')</script>",
  "<img src=x onerror=alert(1)>",
  "<a href=\"javascript:alert(1)\">click</a>",
  "[click](javascript:alert(1))",
  "[click](JaVaScRiPt:alert(1))",
  "![x](javascript:alert(1))",
  "<iframe src=\"https://evil.example\"></iframe>",
  "<svg onload=alert(1)></svg>",
  "<div style=\"background:url(javascript:alert(1))\" onclick=\"alert(1)\">x</div>",
  "<a href=\"data:text/html,<script>alert(1)</script>\">data</a>",
  "\"><script>alert(2)</script>",
].join("\n\n");

/** One tag of a page: its name and its attributes as the browser reads them. */
interface Tag {
  name: string;
  attributes: Record<string, string>;
}

/* The markers the runtime leaves between pieces of text. */
const MARKERS = /<!--[\s\S]*?-->/g;

/*
 * Reads the tags of a page the way a browser does: a quoted attribute value
 * runs to its closing quote, whatever is inside it. Text between tags is
 * skipped. A "<" that came from a post is a tag here only when the page
 * failed to escape it.
 */
function tags(page: string): Tag[] {
  const found: Tag[] = [];
  const tag = /<([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[^\s"'<>\/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*\/?>/g;
  const attribute = /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

  for (const match of page.replace(MARKERS, "").matchAll(tag)) {
    const attributes: Record<string, string> = {};

    for (const pair of match[2].matchAll(attribute)) {
      attributes[pair[1].toLowerCase()] = pair[2] ?? pair[3] ?? pair[4] ?? "";
    }

    found.push({ name: match[1].toLowerCase(), attributes });
  }

  return found;
}

/* Fails when a page's HTML could run script that came from a post. */
function assertInert(page: string): void {
  const all = tags(page);

  assert(all.length > 5, "the page has tags");

  for (const tag of all) {
    assert(!["script", "iframe", "object", "embed", "base", "meta", "link"].includes(tag.name), `no ${tag.name} tag`);

    for (const name of Object.keys(tag.attributes)) {
      const value = tag.attributes[name].replace(/[\s\u0000-\u001f]/g, "").toLowerCase();

      assert(!name.startsWith("on"), `no ${name} attribute on ${tag.name}`);
      assert(name !== "srcdoc", "no srcdoc");

      if (["href", "src", "action", "formaction", "xlink:href", "poster"].includes(name)) {
        assert(!value.startsWith("javascript:") && !value.startsWith("data:") && !value.startsWith("vbscript:"), `no ${value.slice(0, 20)} address`);
      }

      if (name === "style") {
        assert(!value.includes("javascript:") && !value.includes("expression("), "no script in a style");
      }
    }

    if (tag.name === "svg") {
      assert(tag.attributes["data-icon"] !== undefined, "the only svg is one of the package's icons");
    }
  }
}

test("pages", () => {
  test("the discussions page loads the categories and the threads, pinned first, and every link is from its links", () => {
    community(ADA);

    const made = board();
    const data = discussionsLoad(request(), RESPONSE);

    equal(data.title, "Discussions");
    equal(data.categories.map((each) => each.name), ["General", "Help"]);
    equal(data.categories.map((each) => each.threads), ["2 threads", "1 thread"]);
    equal(data.categories[0].slug, "general");
    equal(data.threads.map((each) => each.title), ["Welcome", "Deploy fails", "Theme colors"]);
    equal(data.threads[1].replyCount, 2);
    equal(data.threads[1].lastPoster!.name, "Mo Diaz");
    equal(data.threads[1].author.name, "Ada Park");
    equal(data.threads[1].id, made.deploy.id);
    equal(data.threads[1].categorySlug, "help");
    equal(data.threads[2].lastPoster, null);
    equal(data.paging.pageCount, 1);
    equal(data.canPost, true);
    equal(data.canModerate, false);
    equal(data.signedIn, true);

    const page = new Discussions({ data, links: LINKS }).toHtml().replace(MARKERS, "");

    assert(page.includes("Discussions</h1>"), "the page has its heading");
    assert(page.includes("New thread"), "a member is offered a new thread");
    assert(page.includes("Pinned"), "the pinned thread is marked");
    assert(page.includes("2 replies"), "a row has its reply count");
    assert(page.includes("last by"), "a row names the last to reply");
    assert(addresses(page).includes(`/x/thr-${made.deploy.id}`), "a row links to its thread");
    assert(addresses(page).includes("/x/cat-help"), "a category is linked");
    assert(addresses(page).includes("/x/find"), "the search box sends to the search page");
    assert(addresses(page).includes("/x/start"), "New thread leads to the new thread page");
    assert(addresses(page).includes("/x/all"), "the tab of all threads leads to the discussions page");
    assert(!addresses(page).includes("/x/groups"), "a member is not offered the categories page");
    everyLinkIsFromLinks(page);

    community(MOD);

    const forMod = new Discussions({ data: discussionsLoad(request(), RESPONSE), links: LINKS }).toHtml();

    assert(addresses(forMod).includes("/x/groups"), "a moderator is offered the categories page");
    everyLinkIsFromLinks(forMod);
  });

  test("the discussions page offers a visitor the sign-in page and pages the list", () => {
    setUp(null, {}, { pageSize: 2 });

    const made = board();

    community(null);

    const first = discussionsLoad(request(), RESPONSE);

    equal(first.signedIn, false);
    equal(first.canPost, false);
    equal(first.threads.length, 3);

    setUp(null, {}, { pageSize: 2 });

    const paged = discussionsLoad(request({}, { page: "2" }), RESPONSE);

    equal(paged.threads.map((each) => each.title), ["Theme colors"]);
    equal(paged.paging, { page: 2, pageCount: 2, total: 3 });
    equal(pageQuery(1), "?page=1");
    equal(pageQuery(2), "?page=2");
    equal(pageQuery(2, "the logs"), "?q=the+logs&page=2");
    equal(discussionsLoad(request({}, { page: "99" }), RESPONSE).paging.page, 2);
    equal(discussionsLoad(request({}, { page: "x" }), RESPONSE).paging.page, 1);

    const page = new Discussions({ data: first, links: LINKS }).toHtml().replace(MARKERS, "");

    assert(page.includes("Sign in to post"), "a visitor is offered the sign-in page");
    assert(addresses(page).includes("/x/enter"), "the sign-in page is the one in the page's links");
    assert(!page.includes("New thread"), "a visitor is not offered a new thread");

    const second = new Discussions({ data: paged, links: LINKS }).toHtml().replace(MARKERS, "");

    assert(second.includes("Page 2 of 2"), "the pager names the page");
    assert(addresses(second).includes("?page=1"), "the pager links to the first page as a query");
    assert(addresses(discussionsPage()).includes("?page=2"), "the pager links to the next page as a query");
    everyLinkIsFromLinks(second);
    equal(made.welcome.title, "Welcome");
  });

  test("a removed thread is listed for a moderator and for nobody else", () => {
    community(ADA);

    const made = board();

    removeThread(made.colors.id, MOD, "Spam");

    equal(discussionsLoad(request(), RESPONSE).threads.map((each) => each.title), ["Welcome", "Deploy fails"]);
    equal(categoryLoad(request({ slug: "general" }), RESPONSE).threads.map((each) => each.title), ["Welcome"]);

    community(MOD);

    const data = discussionsLoad(request(), RESPONSE);

    equal(data.threads.map((each) => each.title), ["Welcome", "Deploy fails", "Theme colors"]);
    equal(data.threads[2].removed, true);
    equal(data.canModerate, true);
    assert(new Discussions({ data, links: LINKS }).toHtml().replace(MARKERS, "").includes("Removed"), "the removed thread is marked");
  });

  test("the category page loads the threads of one category", () => {
    community(ADA);

    const made = board();
    const data = categoryLoad(request({ slug: "help" }), RESPONSE);

    equal(data.title, "Help");
    equal(data.id, made.help.id);
    equal(data.threads.map((each) => each.title), ["Deploy fails"]);
    equal(data.categories.map((each) => each.name), ["General", "Help"]);
    equal(data.slug, "help");
    equal(data.categories.map((each) => each.slug), ["general", "help"]);
    equal(data.canPost, true);

    // An app's page ends its new thread link with the category's slug.
    const links = { ...LINKS, newThread: `/x/start?category=${data.slug}` };
    const page = new Category({ data, links }).toHtml().replace(MARKERS, "");

    assert(page.includes("Help</h1>"), "the page has the category's name");
    assert(page.includes("Deploy fails"), "the page lists the thread");
    assert(!page.includes("Theme colors"), "a thread of another category is not listed");
    assert(addresses(page).includes("/x/start?category=help"), "New thread leads where the page's links say");
    assert(addresses(page).includes(`/x/thr-${made.deploy.id}`), "a row links to its thread");
    assert(addresses(page).includes("/x/cat-general"), "another category's tab is linked");
    assert(addresses(page).includes("/x/find"), "the search box sends to the search page");
    everyLinkIsFromLinks(page);

    community(null);

    const forVisitor = new Category({ data: categoryLoad(request({ slug: "help" }), RESPONSE), links }).toHtml();

    assert(addresses(forVisitor).includes("/x/enter"), "a visitor is offered the sign-in page of the page's links");
    everyLinkIsFromLinks(forVisitor);
    assert(throws(() => categoryLoad(request({ slug: "nothing" }), RESPONSE)) instanceof NotFoundError);
  });

  test("the thread page loads the thread, its replies one level deep, and what the person may do", () => {
    community(BEN);

    const made = board();

    toggleReaction(made.deploy.id, null, BEN, ReactionKind.Eyes);
    toggleReaction(made.deploy.id, made.top.id, ADA, ReactionKind.ThumbsUp);
    updateReply(made.top.id, "Check the logs first, please.", BEN);

    const data = threadLoad(request({ id: made.deploy.id }), RESPONSE);

    equal(data.title, "Deploy fails");
    equal(data.thread.categoryName, "Help");
    equal(data.thread.categorySlug, "help");
    equal(data.thread.post.author.name, "Ada Park");
    equal(data.thread.post.mine, false);
    equal(data.thread.post.reactions, [{ kind: ReactionKind.Eyes, count: 1, mine: true }]);
    equal(data.thread.replyCount, 2);
    equal(data.thread.replies.length, 1);
    equal(data.thread.replies[0].mine, true);
    equal(data.thread.replies[0].edited, true);
    equal(data.thread.replies[0].reactions, [{ kind: ReactionKind.ThumbsUp, count: 1, mine: false }]);
    equal(data.thread.replies[0].replies.map((each) => each.body), ["They are under /var/log."]);
    equal(data.thread.replies[0].replies[0].author.badge, "Staff");
    equal(data.thread.following, true);
    equal(data.viewer!.name, "Ben Ortiz");
    equal(data.canPost, true);
    equal(data.canModerate, false);

    const page = new Thread({ data, links: LINKS }).toHtml().replace(MARKERS, "");

    assert(page.includes("Deploy fails</h1>"), "the page has the thread's title");
    assert(page.includes("The command exits early."), "the page has the thread's body");
    assert(page.includes("Check the logs first, please."), "the page has the reply");
    assert(page.includes("They are under /var/log."), "the page has the nested reply");
    assert(page.includes("2 replies"), "the page counts the replies");
    assert(page.includes("edited"), "an edited reply is marked");
    assert(page.includes("Staff"), "a person's badge is shown");
    assert(page.includes("Add a reply"), "a member has the reply box");
    assert(page.includes("Following"), "a follower sees that they follow");
    assert(!page.includes("Pin to top"), "a member has no moderator tools");
    assert(page.includes("/avatars/ben.png"), "a person's avatar is shown");
    equal(addresses(page).slice(0, 2), ["/x/all", "/x/cat-help"]);
    assert(addresses(page).includes(replyFragment(made.top.id)), "a reply's time links to the reply's place on the page");
    equal(replyFragment("abc"), "#reply-abc");
    everyLinkIsFromLinks(page);
  });

  test("the thread page shows a visitor the thread and a sign-in link in place of the reply box", () => {
    community(null);

    const made = board();
    const data = threadLoad(request({ id: made.deploy.id }), RESPONSE);

    equal(data.viewer, null);
    equal(data.canPost, false);
    equal(data.thread.following, false);

    const page = new Thread({ data, links: LINKS }).toHtml().replace(MARKERS, "");

    assert(page.includes("The command exits early."), "a visitor reads the thread");
    assert(page.includes("to reply."), "a visitor is told how to reply");
    assert(addresses(page).includes("/x/enter"), "Sign in leads to the sign-in page of the page's links");
    everyLinkIsFromLinks(page);
    assert(!page.includes("Add a reply"), "a visitor has no reply box");
    assert(!page.includes(">Edit<"), "a visitor has no edit button");
  });

  test("the thread page gives a moderator the tools and a locked thread says it is locked", () => {
    community(MOD);

    const made = board();

    setLocked(made.deploy.id, true);

    const data = threadLoad(request({ id: made.deploy.id }), RESPONSE);

    equal(data.canModerate, true);
    equal(data.thread.locked, true);

    const page = new Thread({ data, links: LINKS }).toHtml().replace(MARKERS, "");

    assert(page.includes("Unlock"), "a moderator can unlock");
    assert(page.includes("Pin to top"), "a moderator can pin");
    assert(page.includes("This thread is locked."), "the page says the thread is locked");
    assert(page.includes("Add a reply"), "a moderator can still reply");

    community(BEN);

    const forBen = new Thread({ data: threadLoad(request({ id: made.deploy.id }), RESPONSE), links: LINKS }).toHtml().replace(MARKERS, "");

    assert(forBen.includes("This thread is locked."), "a member is told the thread is locked");
    assert(!forBen.includes("Add a reply"), "a member has no reply box on a locked thread");
  });

  test("a removed reply keeps its place and its text is not sent to the browser", () => {
    community(ADA);

    const made = board();

    removeReply(made.top.id, MOD, "Off topic");

    const data = threadLoad(request({ id: made.deploy.id }), RESPONSE);
    const removed = data.thread.replies[0];

    equal(removed.removed, true);
    equal(removed.body, null);
    equal(removed.markdown, null);
    equal(removed.removedReason, "Off topic");
    equal(removed.replies.map((each) => each.body), ["They are under /var/log."]);
    equal(data.thread.replyCount, 1);
    assert(!JSON.stringify(data.thread).includes("Check the logs first."), "the removed text is not in the page's data");

    const page = new Thread({ data, links: LINKS }).toHtml().replace(MARKERS, "");

    assert(page.includes("This reply was removed."), "the page says the reply was removed");
    assert(page.includes("Off topic"), "the page gives the reason");
    assert(!page.includes("Check the logs first."), "the removed text is not in the page");
    assert(page.includes("They are under /var/log."), "the reply under it is still shown");
  });

  test("a removed reply with nothing under it is shown only to a moderator", () => {
    community(ADA);

    const made = board();

    removeReply(made.nested.id, MOD);

    const lone = reply(made.deploy.id, "Lone reply");

    removeReply(lone.id, MOD);

    const forAda = threadLoad(request({ id: made.deploy.id }), RESPONSE).thread;

    equal(forAda.replies.map((each) => each.id), [made.top.id]);
    equal(forAda.replies[0].replies, []);
    equal(forAda.replyCount, 1);

    community(MOD);

    const data = threadLoad(request({ id: made.deploy.id }), RESPONSE);

    equal(data.thread.replies.map((each) => each.id), [made.top.id, lone.id]);
    equal(data.thread.replies[0].replies.map((each) => each.removed), [true]);
    equal(data.thread.replies[1].body, null);
    assert(new Thread({ data, links: LINKS }).toHtml().replace(MARKERS, "").includes("Restore"), "a moderator can restore a removed reply");
  });

  test("a removed thread is not found, except by a moderator and by its author", () => {
    community(BEN);

    const made = board();

    removeThread(made.deploy.id, MOD, "Spam");

    assert(throws(() => threadLoad(request({ id: made.deploy.id }), RESPONSE)) instanceof NotFoundError);

    community(null);

    assert(throws(() => threadLoad(request({ id: made.deploy.id }), RESPONSE)) instanceof NotFoundError);

    community(ADA);

    const forAuthor = threadLoad(request({ id: made.deploy.id }), RESPONSE);

    equal(forAuthor.thread.removed, true);
    equal(forAuthor.thread.post.body, null);

    const page = new Thread({ data: forAuthor, links: LINKS }).toHtml().replace(MARKERS, "");

    assert(page.includes("This thread was removed."), "the author is told the thread was removed");
    assert(!page.includes("The command exits early."), "the removed text is not in the page");
    assert(!page.includes("Add a reply"), "a removed thread has no reply box");

    community(MOD);

    assert(new Thread({ data: threadLoad(request({ id: made.deploy.id }), RESPONSE), links: LINKS }).toHtml().replace(MARKERS, "").includes("Restore thread"));
  });

  test("the thread page throws NotFoundError for a thread that does not exist", () => {
    community(ADA);

    assert(throws(() => threadLoad(request({ id: NO_ID }), RESPONSE)) instanceof NotFoundError);
    assert(throws(() => threadLoad(request({ id: "not-an-id" }), RESPONSE)) instanceof NotFoundError);
    assert(throws(() => threadLoad(request(), RESPONSE)) instanceof NotFoundError);
  });

  test("the new thread page loads the categories and the one the query names", () => {
    community(ADA);

    const made = board();
    const data = newThreadLoad(request({}, { category: "help" }), RESPONSE);

    equal(data.title, "New thread");
    equal(data.categories, [{ id: made.general.id, name: "General" }, { id: made.help.id, name: "Help" }]);
    equal(data.categoryId, made.help.id);
    equal(newThreadLoad(request(), RESPONSE).categoryId, made.general.id);
    equal(newThreadLoad(request({}, { category: "nothing" }), RESPONSE).categoryId, made.general.id);

    const page = new NewThread({ data, links: LINKS }).toHtml().replace(MARKERS, "");

    assert(page.includes("New thread</h1>"), "the page has its heading");
    assert(page.includes("Post thread"), "the page has its button");
    assert(page.includes("General") && page.includes("Help"), "the page offers the categories");
    equal(addresses(page), ["/x/all", "/x/all"], "the link back and Cancel lead to the discussions page");
  });

  test("the new thread page throws an AuthError for a visitor and redirects nowhere", () => {
    community(null);
    board();

    assert(throws(() => newThreadLoad(request(), RESPONSE)) instanceof AuthError);
  });

  test("the new thread page with no category says so", () => {
    community(ADA);

    const data = newThreadLoad(request(), RESPONSE);

    equal(data.categories, []);
    equal(data.categoryId, "");
    assert(new NewThread({ data, links: LINKS }).toHtml().replace(MARKERS, "").includes("There is no category to post in yet."));
  });

  test("the search page loads the threads that match and says how many", () => {
    community(null);

    const made = board();
    const data = searchLoad(request({}, { q: " logs " }), RESPONSE);

    equal(data.title, "Search: logs");
    equal(data.query, "logs");
    equal(data.found, "1 thread");
    equal(data.hits.map((hit) => hit.thread.id), [made.deploy.id]);
    assert(data.hits[0].excerpt.includes("logs"), "the excerpt has the word");

    // The search page takes no link to itself: its search box has no action,
    // so the browser asks the address it is on.
    const links = { discussions: LINKS.discussions, thread: LINKS.thread, category: LINKS.category };
    const page = new Search({ data, links }).toHtml().replace(MARKERS, "");

    assert(page.includes("Deploy fails"), "the page lists the thread");
    assert(page.includes("1 thread"), "the page says how many matched");
    equal(addresses(page), ["/x/all", `/x/thr-${made.deploy.id}`, "/x/cat-help"]);
    assert(!/<form[^>]*\saction=/.test(page), "the search box has no action");
  });

  test("the search page links its other pages as a query that keeps the words", () => {
    setUp(ADA, {}, { pageSize: 1 });

    const general = category("General", 1);

    thread(general.id, "Logs one", "Where are the logs?");
    thread(general.id, "Logs two", "Rotate the logs.");

    const data = searchLoad(request({}, { q: "the logs" }), RESPONSE);
    const page = new Search({ data, links: LINKS }).toHtml().replace(MARKERS, "");

    equal(data.paging.pageCount, 2);
    assert(addresses(page).includes("?q=the+logs&amp;page=2"), "the next page is a query with the words");
    everyLinkIsFromLinks(page);
  });

  test("the search page before a search and with no match", () => {
    community(ADA);
    board();

    const empty = searchLoad(request(), RESPONSE);

    equal(empty.title, "Search");
    equal(empty.query, "");
    equal(empty.found, "");
    equal(empty.hits, []);
    assert(new Search({ data: empty, links: LINKS }).toHtml().replace(MARKERS, "").includes("Type a word or a phrase."));

    const none = searchLoad(request({}, { q: "xylophone" }), RESPONSE);

    equal(none.found, "0 threads");
    assert(new Search({ data: none, links: LINKS }).toHtml().replace(MARKERS, "").includes("No thread or reply has those words."));
  });

  test("hostile text in a title, a body, a reply, a name and a search cannot run script in any page", () => {
    const evilName = "<img src=x onerror=alert(9)>' onmouseover='alert(6)\" onfocus=\"alert(6)";

    community(ADA, { user: () => ({ name: evilName, badge: "<script>alert(8)</script>", avatarUrl: "javascript:alert(7)" }) });

    const general = category("General <script>alert(3)</script>");
    const hostile = thread(general.id, "<script>alert('title')</script> \"><img src=x onerror=alert(4)> ' onclick='alert(4)", HOSTILE);
    const top = reply(hostile.id, HOSTILE);

    recordReply({ threadId: hostile.id, authorUserId: BEN, body: HOSTILE, parentReplyId: top.id });

    const links = LINKS;
    const threadPage = new Thread({ data: threadLoad(request({ id: hostile.id }), RESPONSE), links }).toHtml().replace(MARKERS, "");
    const listPage = new Discussions({ data: discussionsLoad(request(), RESPONSE), links }).toHtml().replace(MARKERS, "");
    const categoryPage = new Category({ data: categoryLoad(request({ slug: general.slug }), RESPONSE), links }).toHtml().replace(MARKERS, "");
    const searchPage = new Search({ data: searchLoad(request({}, { q: "alert <script>alert(5)</script>" }), RESPONSE), links }).toHtml().replace(MARKERS, "");
    const newPage = new NewThread({ data: newThreadLoad(request(), RESPONSE), links }).toHtml().replace(MARKERS, "");

    for (const page of [threadPage, listPage, categoryPage, searchPage, newPage]) {
      assertInert(page);
    }

    assert(threadPage.includes("&lt;script>alert("), "the hostile title is shown as text");
    assert(threadPage.includes("click"), "the text of a refused link is still shown");
    assert(searchPage.includes("&lt;script>alert(5)"), "the searched words are shown as text");
    equal(tags(threadPage).filter((tag) => tag.name === "img" && tag.attributes.class !== "avatar-image"), []);
  });
});
