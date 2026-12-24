import { Request, Response } from "@elements/app";
import { authorize, discussOptions } from "../../configure";
import { CommunityDiscussAction, Paging, SearchHit, countText } from "../../models";
import { searchThreads } from "../../search";
import { pageOf, paging, readableCategories, threadListItems } from "../../views";

/** What the search page shows. */
export interface SearchData {
  title: string;

  /** The words searched for, or "" before a search. */
  query: string;

  /** "3 threads", or "" before a search. */
  found: string;
  hits: SearchHit[];
  paging: Paging;
}

/** The links of the search page. The app's page passes them to `<Search>`. */
export interface SearchLinks {
  /** The discussions page, for the link back. */
  discussions: string;

  /** The page of the thread with an id. */
  thread: (id: string) => string;

  /**
   * The page of the category with a slug. null when the app has no category
   * page, and a category's name is then text with no link.
   */
  category: ((slug: string) => string) | null;
}

/**
 * Loads the search page. The words are `req.query.q` and the page number is
 * `req.query.page`.
 *
 * @server
 */
export default function load(req: Request, res: Response): SearchData {
  authorize(CommunityDiscussAction.Read, { operation: "search page" });

  const options = discussOptions();
  const query = String(req.query?.q ?? "").trim();
  const asked = pageOf(req.query?.page);

  // Only the categories the hook lets this person read are searched.
  const readable = readableCategories("search page").map((category) => category.id);
  const result = searchThreads(query, asked, options.pageSize, readable);
  const items = threadListItems(result.rows);

  return {
    title: query === "" ? "Search" : `Search: ${query}`,
    query,
    found: query === "" ? "" : countText(result.total, "thread", "threads"),
    hits: items.map((thread, index) => ({ thread, excerpt: result.rows[index].excerpt })),
    paging: paging(asked, result.total, options.pageSize),
  };
}
