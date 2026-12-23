import { Request, Response, redirect } from "@elements/app";
import { listCategories } from "../../categories";
import { authorize, currentUser, discussOptions } from "../../configure";
import { CommunityDiscussAction } from "../../models";

/** A category the new thread form offers. */
export interface CategoryChoice {
  id: string;
  name: string;
}

/** What the new thread page shows. */
export interface NewThreadData {
  title: string;
  path: string;
  categories: CategoryChoice[];

  /** The id of the category chosen when the page opens, or "" with no category. */
  categoryId: string;
}

/**
 * Loads the new thread page. An app routes it at `<path>/new`. A visitor
 * who is not signed in is sent to the sign-in page. `req.query.category` is
 * the slug of the category chosen when the page opens.
 *
 * @server
 */
export default function load(req: Request, res: Response): NewThreadData {
  const options = discussOptions();

  if (currentUser() === null) {
    redirect(`${options.signInPath}?next=${encodeURIComponent(`${options.path}/new`)}`);
  }

  authorize(CommunityDiscussAction.Post, { operation: "new thread page" });

  const categories = listCategories();
  const asked = String(req.query?.category ?? "");
  const chosen = categories.find((category) => category.slug === asked) ?? categories[0];

  return {
    title: "New thread",
    path: options.path,
    categories: categories.map((category) => ({ id: category.id, name: category.name })),
    categoryId: chosen?.id ?? "",
  };
}
