import { AuthError, Request, Response } from "@elements/app";
import { authorize, currentUser } from "../../configure";
import { CommunityDiscussAction } from "../../models";
import { readableCategories } from "../../views";

/** A category the new thread form offers. */
export interface CategoryChoice {
  id: string;
  name: string;
}

/** What the new thread page shows. */
export interface NewThreadData {
  title: string;
  categories: CategoryChoice[];

  /** The id of the category chosen when the page opens, or "" with no category. */
  categoryId: string;
}

/** The links of the new thread page. The app's page passes them to `<NewThread>`. */
export interface NewThreadLinks {
  /** The discussions page, for the link back and for Cancel. */
  discussions: string;

  /** The page of the thread with an id. The page opens the new thread with it. */
  thread: (id: string) => string;
}

/**
 * Loads the new thread page. It throws an AuthError for a visitor who is
 * not signed in, which the app answers as it answers every signed-out
 * request, such as with its sign-in page. `req.query.category` is the slug
 * of the category chosen when the page opens.
 *
 * @server
 */
export default function load(req: Request, res: Response): NewThreadData {
  if (currentUser() === null) {
    throw new AuthError();
  }

  authorize(CommunityDiscussAction.Post, { operation: "new thread page" });

  // The form offers the categories the hook lets this person read, so a
  // category it keeps from them is not named, as a slug no category has.
  const categories = readableCategories("new thread page").filter((category) => category.archivedAt === null);
  const asked = String(req.query?.category ?? "");
  const chosen = categories.find((category) => category.slug === asked) ?? categories[0];

  return {
    title: "New Thread",
    categories: categories.map((category) => ({ id: category.id, name: category.name })),
    categoryId: chosen?.id ?? "",
  };
}
