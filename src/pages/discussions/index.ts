import { Request, Response } from "@elements/app";
import { listCategories } from "../../categories";
import { allowed, authorize, discussOptions } from "../../configure";
import { CommunityDiscussAction, Paging, ThreadListItem, ago, countText } from "../../models";
import { countThreads, listThreads } from "../../threads";
import { pageOf, paging, threadListItems } from "../../views";

/** A category as the discussions page lists it. */
export interface CategoryItem {
  id: string;
  name: string;
  href: string;
  description: string | null;

  /** "12 threads". */
  threads: string;

  /** When a thread of it last had activity, such as "3h ago", or "" with no thread. */
  lastAgo: string;
}

/**
 * What the discussions page shows. title is the page's title, for the
 * app's <title>. path is the discussions path from the app's config, and
 * the links in the page start with it.
 */
export interface DiscussionsData {
  title: string;
  path: string;
  categories: CategoryItem[];

  /** Every thread that is not removed: pinned first, then by latest activity. */
  threads: ThreadListItem[];
  paging: Paging;

  /** Whether the current person may start a thread. */
  canPost: boolean;
  canModerate: boolean;

  /** Whether somebody is signed in. A visitor is offered the sign-in page. */
  signedIn: boolean;
  signInHref: string;
}

/**
 * Loads the discussions page: the categories and one page of every thread.
 * An app routes it at `<path>`. The page number is `req.query.page`. It has
 * a route's signature, so an app's route passes its own req and res.
 *
 * @server
 */
export default function load(req: Request, res: Response): DiscussionsData {
  const userId = authorize(CommunityDiscussAction.Read, { operation: "discussions page" });
  const options = discussOptions();
  const canModerate = allowed(CommunityDiscussAction.Moderate, { operation: "moderate" });
  const filter = { includeRemoved: canModerate };
  const pages = paging(pageOf(req.query?.page), countThreads(filter), options.pageSize, (page) => {
    return page > 1 ? `${options.path}?page=${page}` : options.path;
  });

  const now = new Date();

  const categories = listCategories().map((category) => {
    return {
      id: category.id,
      name: category.name,
      href: `${options.path}/c/${category.slug}`,
      description: category.description,
      threads: countText(category.threadCount, "thread", "threads"),
      lastAgo: category.lastActivityAt === null ? "" : ago(category.lastActivityAt, now),
    };
  });

  return {
    title: "Discussions",
    path: options.path,
    categories,
    threads: threadListItems(listThreads({ ...filter, page: pages.page })),
    paging: pages,
    canPost: userId !== null && allowed(CommunityDiscussAction.Post, { operation: "createThread" }),
    canModerate,
    signedIn: userId !== null,
    signInHref: `${options.signInPath}?next=${encodeURIComponent(options.path)}`,
  };
}
