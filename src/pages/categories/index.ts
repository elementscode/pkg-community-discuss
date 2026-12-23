import { Request, Response } from "@elements/app";
import { categoryRows } from "../../categories";
import { authorizePoster, discussOptions } from "../../configure";
import { CategoryRow, CommunityDiscussAction } from "../../models";

/** What the categories page shows. */
export interface CategoriesData {
  title: string;
  path: string;

  /** Every category in its listed order, archived ones included. */
  categories: CategoryRow[];
}

/**
 * Loads the categories page, where a moderator adds, renames, reorders and
 * archives the categories. An app routes it at `<path>/categories`.
 *
 * @server
 */
export default function load(req: Request, res: Response): CategoriesData {
  authorizePoster(CommunityDiscussAction.Moderate, { operation: "categories page" });

  return {
    title: "Categories",
    path: discussOptions().path,
    categories: categoryRows(),
  };
}
