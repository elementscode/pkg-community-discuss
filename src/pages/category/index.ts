import { Request, Response } from "@elements/app";
import { findCategoryBySlug, listCategories } from "../../categories";
import { allowed, authorize, discussOptions } from "../../configure";
import { CommunityDiscussAction, Paging, ThreadListItem } from "../../models";
import { countThreads, listThreads } from "../../threads";
import { pageOf, paging, threadListItems } from "../../views";

/** What the page of one category shows. */
export interface CategoryData {
  title: string;
  path: string;
  id: string;
  name: string;
  description: string | null;

  /** Every category, for the tabs. */
  categories: { id: string; name: string; href: string }[];

  /** The category's threads that are not removed: pinned first, then by latest activity. */
  threads: ThreadListItem[];
  paging: Paging;
  canPost: boolean;
  canModerate: boolean;
  signedIn: boolean;
  signInHref: string;

  /** The new thread page with this category chosen. */
  newHref: string;
}

/**
 * Loads the page of the category whose slug is `req.params.slug`. An app
 * routes it at `<path>/c/:slug`. It throws a NotFoundError when no category
 * has the slug.
 *
 * @server
 */
export default function load(req: Request, res: Response): CategoryData {
  const userId = authorize(CommunityDiscussAction.Read, { operation: "category page" });
  const options = discussOptions();
  const category = findCategoryBySlug(String(req.params?.slug ?? ""));
  const canModerate = allowed(CommunityDiscussAction.Moderate, { operation: "moderate", categoryId: category.id });
  const filter = { categoryId: category.id, includeRemoved: canModerate };
  const here = `${options.path}/c/${category.slug}`;
  const pages = paging(pageOf(req.query?.page), countThreads(filter), options.pageSize, (page) => {
    return page > 1 ? `${here}?page=${page}` : here;
  });

  return {
    title: category.name,
    path: options.path,
    id: category.id,
    name: category.name,
    description: category.description,
    categories: listCategories().map((each) => {
      return { id: each.id, name: each.name, href: `${options.path}/c/${each.slug}` };
    }),
    threads: threadListItems(listThreads({ ...filter, page: pages.page })),
    paging: pages,
    canPost: userId !== null && allowed(CommunityDiscussAction.Post, { operation: "createThread", categoryId: category.id }),
    canModerate,
    signedIn: userId !== null,
    signInHref: `${options.signInPath}?next=${encodeURIComponent(here)}`,
    newHref: `${options.path}/new?category=${category.slug}`,
  };
}
