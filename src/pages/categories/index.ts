import { Request, Response } from "@elements/app";
import { categoryRows } from "../../categories";
import { authorizePoster } from "../../configure";
import { CategoryRow, CommunityDiscussAction } from "../../models";

/** What the categories page shows. */
export interface CategoriesData {
  title: string;

  /** Every category in its listed order, archived ones included. */
  categories: CategoryRow[];
}

/** The links of the categories page. The app's page passes them to `<Categories>`. */
export interface CategoriesLinks {
  /** The discussions page, for the link back. */
  discussions: string;

  /**
   * The page of the category with a slug. null when the app has no category
   * page, and a category's name is then text with no link.
   */
  category: ((slug: string) => string) | null;
}

/**
 * Loads the categories page, where a moderator adds, renames, reorders and
 * archives the categories.
 *
 * @server
 */
export default function load(req: Request, res: Response): CategoriesData {
  authorizePoster(CommunityDiscussAction.Moderate, { operation: "categories page" });

  return {
    title: "Categories",
    categories: categoryRows(),
  };
}
