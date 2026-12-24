import { Request, Response } from "@elements/app";
import { allowed, authorize, discussOptions } from "../../configure";
import { CommunityDiscussAction, Paging, ThreadListItem, ago, countText } from "../../models";
import { countThreads, listThreads } from "../../threads";
import { pageOf, paging, readableCategories, threadListItems } from "../../views";

/** A category as the discussions page lists it. */
export interface CategoryItem {
  id: string;
  name: string;

  /** The category's slug, which the page gives to its `links.category`. */
  slug: string;
  description: string | null;

  /** "12 threads". */
  threads: string;

  /** When a thread of it last had activity, such as "3h ago", or "" with no thread. */
  lastAgo: string;
}

/** What the discussions page shows. title is the page's title, for the app's <title>. */
export interface DiscussionsData {
  title: string;
  categories: CategoryItem[];

  /** Every thread that is not removed: pinned first, then by latest activity. */
  threads: ThreadListItem[];
  paging: Paging;

  /** Whether the current person may start a thread. */
  canPost: boolean;
  canModerate: boolean;

  /** Whether somebody is signed in. A visitor is offered the sign-in page. */
  signedIn: boolean;
}

/** The links of the discussions page. The app's page passes them to `<Discussions>`. */
export interface DiscussionsLinks {
  /** The discussions page itself, for the tab of all threads. */
  discussions: string;

  /**
   * The page of the category with a slug. null when the app has no category
   * page: a category's name is then text with no link, and the page has no
   * tabs.
   */
  category: ((slug: string) => string) | null;

  /** The page of the thread with an id. */
  thread: (id: string) => string;

  /**
   * The search page, which the search box sends its words to as "q". null
   * when the app has no search page, and the page then has no search box.
   */
  search: string | null;

  /** The new thread page. */
  newThread: string;

  /**
   * The categories page, which a moderator is offered. null when the app
   * has no categories page, and the page then draws no link to it.
   */
  categories: string | null;

  /**
   * The app's sign-in page, offered to a visitor who is not signed in. null
   * when the app has no sign-in page, and the page then draws no link to it.
   */
  signIn: string | null;
}

/**
 * Loads the discussions page: the categories and one page of every thread.
 * The page number is `req.query.page`. It has a route's signature, so an
 * app's route passes its own req and res.
 *
 * @server
 */
export default function load(req: Request, res: Response): DiscussionsData {
  const userId = authorize(CommunityDiscussAction.Read, { operation: "discussions page" });
  const options = discussOptions();
  const canModerate = allowed(CommunityDiscussAction.Moderate, { operation: "moderate" });

  // The page lists the categories the hook lets this person read, and the
  // threads of those categories alone.
  const readable = readableCategories("discussions page");
  const filter = { includeRemoved: canModerate, categoryIds: readable.map((category) => category.id) };
  const pages = paging(pageOf(req.query?.page), countThreads(filter), options.pageSize);

  const now = new Date();

  const categories = readable.filter((category) => category.archivedAt === null).map((category) => {
    return {
      id: category.id,
      name: category.name,
      slug: category.slug,
      description: category.description,
      threads: countText(category.threadCount, "thread", "threads"),
      lastAgo: category.lastActivityAt === null ? "" : ago(category.lastActivityAt, now),
    };
  });

  return {
    title: "Discussions",
    categories,
    threads: threadListItems(listThreads({ ...filter, page: pages.page })),
    paging: pages,
    canPost: userId !== null && allowed(CommunityDiscussAction.Post, { operation: "createThread" }),
    canModerate,
    signedIn: userId !== null,
  };
}
