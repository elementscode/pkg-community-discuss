import { Request, Response } from "@elements/app";
import { findCategoryBySlug } from "../../categories";
import { allowed, authorize, authorizeRead, discussOptions } from "../../configure";
import { CommunityDiscussAction, Paging, ThreadListItem } from "../../models";
import { countThreads, listThreads } from "../../threads";
import { pageOf, paging, readableCategories, threadListItems } from "../../views";

/** What the page of one category shows. */
export interface CategoryData {
  title: string;
  id: string;

  /** The category's slug, which the route gave as `req.params.slug`. */
  slug: string;
  description: string | null;

  /** Whether a moderator archived the category. An archived category takes no new thread. */
  archived: boolean;

  /** Every category in use, for the tabs. */
  categories: { id: string; name: string; slug: string }[];

  /** One page of the category's threads that are not removed: pinned first, then by latest activity. */
  threads: ThreadListItem[];
  paging: Paging;
  canPost: boolean;
  canModerate: boolean;
  signedIn: boolean;
}

/** The links of the page of one category. The app's page passes them to `<Category>`. */
export interface CategoryLinks {
  /** The discussions page, for the tab of all threads. */
  discussions: string;

  /** The page of the category with a slug, for the tabs. */
  category: (slug: string) => string;

  /** The page of the thread with an id. */
  thread: (id: string) => string;

  /**
   * The search page, which the search box sends its words to as "q". null
   * when the app has no search page, and the page then has no search box.
   */
  search: string | null;

  /**
   * The new thread page. An app ends the address with "?category=" and
   * `data.slug`, and the new thread page opens with this category chosen.
   */
  newThread: string;

  /**
   * The app's sign-in page, offered to a visitor who is not signed in. null
   * when the app has no sign-in page, and the page then draws no link to it.
   */
  signIn: string | null;
}

/**
 * Loads the page of the category whose slug is `req.params.slug`: one page
 * of its threads. The page number is `req.query.page`. It throws a
 * NotFoundError when no category has the slug.
 *
 * @server
 */
export default function load(req: Request, res: Response): CategoryData {
  const userId = authorize(CommunityDiscussAction.Read, { operation: "category page" });
  const options = discussOptions();
  const category = findCategoryBySlug(String(req.params?.slug ?? ""));

  // The hook is asked again about this category, by its id. A category it
  // refuses is not found, as a slug no category has.
  authorizeRead({ operation: "category page", categoryId: category.id }, "No category has that address.");

  const canModerate = allowed(CommunityDiscussAction.Moderate, { operation: "moderate", categoryId: category.id });
  const filter = { categoryId: category.id, includeRemoved: canModerate };
  const pages = paging(pageOf(req.query?.page), countThreads(filter), options.pageSize);
  const archived = category.archivedAt !== null;

  const mayPost = !archived
    && userId !== null
    && allowed(CommunityDiscussAction.Post, { operation: "createThread", categoryId: category.id });

  return {
    title: category.name,
    id: category.id,
    slug: category.slug,
    description: category.description,
    archived,
    categories: readableCategories("category page")
      .filter((each) => each.archivedAt === null)
      .map((each) => {
        return { id: each.id, name: each.name, slug: each.slug };
      }),
    threads: threadListItems(listThreads({ ...filter, page: pages.page })),
    paging: pages,
    canPost: mayPost,
    canModerate,
    signedIn: userId !== null,
  };
}
