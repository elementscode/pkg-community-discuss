import { equal, test } from "@elements/app";
import * as communityDiscuss from "./index";
import { ReplyNotificationData, replyFragment } from "./models";
import type { CategoriesLinks } from "./pages/categories";
import type { CategoryLinks } from "./pages/category";
import type { DiscussionsLinks } from "./pages/discussions";
import type { NewThreadLinks } from "./pages/new-thread";
import type { SearchLinks } from "./pages/search";
import type { ThreadLinks } from "./pages/thread";
import { ADA, BEN, category, reply, thread } from "./test-data";

/*
 * The README's examples of what an app writes now that the package holds no
 * path and no URL: the links each page of the app passes, and the onReplied
 * hook that builds the two URLs of the email. The build type checks them
 * here, and the test runs the hook. APP_URL stands for getAppUrl() of
 * @elements/app, which a package's own test has no app to ask.
 */

const APP_URL = "https://example.test";

const discussions: DiscussionsLinks = {
  discussions: "/community",
  category: (slug) => `/community/c/${slug}`,
  thread: (id) => `/community/threads/${id}`,
  search: "/community/search",
  newThread: "/community/new",
  categories: "/b/support/categories",
  signIn: "/account/sign-in?next=/community",
};

function categoryLinks(slug: string): CategoryLinks {
  return {
    discussions: "/community",
    category: (each) => `/community/c/${each}`,
    thread: (id) => `/community/threads/${id}`,
    search: "/community/search",
    newThread: `/community/new?category=${slug}`,
    signIn: `/account/sign-in?next=/community/c/${slug}`,
  };
}

function threadLinks(threadId: string): ThreadLinks {
  return {
    discussions: "/community",
    category: (slug) => `/community/c/${slug}`,
    signIn: `/account/sign-in?next=/community/threads/${threadId}`,
  };
}

const newThread: NewThreadLinks = {
  discussions: "/community",
  thread: (id) => `/community/threads/${id}`,
};

const search: SearchLinks = {
  discussions: "/community",
  thread: (id) => `/community/threads/${id}`,
  category: (slug) => `/community/c/${slug}`,
};

const categories: CategoriesLinks = {
  discussions: "/community",
  category: (slug) => `/community/c/${slug}`,
};

const sent: { to: string; data: ReplyNotificationData }[] = [];

function configureAsTheReadmeDoes(): void {
  communityDiscuss.configure({ pageSize: 25 }, {
    authorize: () => true,
    currentUserId: () => ADA,
    onReplied: (added, about, followerUserIds) => {
      const threadUrl = `${APP_URL}/community/threads/${about.id}`;

      const data = communityDiscuss.replyNotificationData(added, about, {
        replyUrl: `${threadUrl}${replyFragment(added.id)}`,
        threadUrl,
      });

      for (const userId of followerUserIds) {
        sent.push({ to: userId, data });
      }
    },
  });
}

test("the readme's onReplied hook gives each follower an email whose links the app built", () => {
  configureAsTheReadmeDoes();

  const started = thread(category(`Readme ${crypto.randomUUID().slice(0, 8)}`).id, "Deploy fails");
  const added = reply(started.id, "Check the logs first.");

  communityDiscuss.configure();

  equal(sent.map((each) => each.to), [ADA]);
  equal(added.authorUserId, BEN);
  equal(sent[0].data.threadUrl, `https://example.test/community/threads/${started.id}`);
  equal(sent[0].data.replyUrl, `https://example.test/community/threads/${started.id}#reply-${added.id}`);
});

test("the readme's links name a page for every link a page shows", () => {
  equal(discussions.thread("abc"), "/community/threads/abc");
  equal(categoryLinks("help").newThread, "/community/new?category=help");
  equal(threadLinks("abc").signIn, "/account/sign-in?next=/community/threads/abc");
  equal(newThread.thread("abc"), "/community/threads/abc");
  equal(search.category?.("help"), "/community/c/help");
  equal(categories.category?.("help"), "/community/c/help");
});
