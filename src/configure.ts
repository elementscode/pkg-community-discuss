import { ForbiddenError } from "@elements/app";
import { DiscussAction, DiscussRequest, DiscussUser, Reference, ReferenceSource, Reply, Thread } from "./models";

/**
 * Plain values from the app's config.jsoc, passed as `config.communityDiscuss`.
 */
export interface DiscussOptions {
  /** The path the app routes the discussion pages under. Links in the pages start with it. */
  path?: string;

  /** The path of the app's sign-in page. A visitor who is not signed in is sent to it to post. */
  signInPath?: string;

  /**
   * The site's address, such as "https://example.com", with no slash at the
   * end. The URLs given to the hooks start with it, so an email can link to
   * a thread. Left out, those URLs are paths.
   */
  siteUrl?: string;

  /** How many threads a page of a list shows. */
  pageSize?: number;
}

/**
 * Functions the app passes to the package. A name that starts with `on` is
 * an event the package reports. A plain verb or noun is a function the app
 * supplies. Each may return a promise, and the package waits for it.
 */
export interface DiscussHooks {
  /**
   * Decides whether the current session may take an action. It throws to
   * refuse. Every page's load function and every `@rpc` function calls it
   * first with the action and what the action is about. With no `authorize`
   * passed, they refuse. A rate limit or a spam check goes here.
   */
  authorize?: (action: DiscussAction, about: DiscussRequest) => unknown;

  /** The id of the current user. Null, or no hook, is a visitor who is not signed in. */
  currentUserId?: () => string | null | Promise<string | null>;

  /**
   * How a person is shown: a name, and where the app has them an avatar and
   * a badge. The package knows nothing else about the app's users. With no
   * hook, or for an id the hook does not know, the name is "Member".
   */
  user?: (userId: string) => DiscussUser | null | undefined | Promise<DiscussUser | null | undefined>;

  /**
   * A thread was started. Called inside the transaction that adds it, so
   * the hook's writes commit with the thread and a throw rolls both back.
   */
  onThreadCreated?: (thread: Thread) => unknown;

  /**
   * A reply was added. followerUserIds is the people who follow the thread,
   * without the reply's author. An app sends its notification email here.
   * Called inside the transaction that adds the reply.
   */
  onReplied?: (reply: Reply, thread: Thread, followerUserIds: string[]) => unknown;

  /**
   * Finds what a text refers to. It is given the Markdown of one post and
   * returns a reference for each token it knows, such as "#12", and the
   * current person may see. The page links each token and shows the title
   * and state the hook returned. Nothing it returns is stored.
   */
  references?: (text: string) => Reference[] | Promise<Reference[]>;

  /**
   * A post that holds a reference was added or edited. Called once for each
   * reference of each post, inside the transaction that writes the post.
   */
  onReferenced?: (reference: Reference, from: ReferenceSource) => unknown;
}

const DEFAULTS: Required<DiscussOptions> = {
  path: "/discussions",
  signInPath: "/signin",
  siteUrl: "",
  pageSize: 25,
};

let options: Required<DiscussOptions> = DEFAULTS;

let hooks: DiscussHooks = {};

/**
 * Sets the options and hooks. Call it in the app's setup/packages.ts, which
 * the web server, the job worker and tests all run.
 *
 * @server
 */
export function configure(opts?: DiscussOptions, fns?: DiscussHooks): void {
  options = { ...DEFAULTS, ...opts };
  hooks = { ...fns };
}

/** @server */
export function discussOptions(): Required<DiscussOptions> {
  return options;
}

/** @server */
export function discussHooks(): DiscussHooks {
  return hooks;
}

/**
 * Returns the value of a hook that may be async. The build awaits this
 * call, so the functions that call hooks are written like the rest of the
 * package, without `await`.
 *
 * @redirect to=settleAsync
 */
export function settle<T>(value: T | Promise<T>): T {
  return value as T;
}

export async function settleAsync<T>(value: T | Promise<T>): Promise<T> {
  return await value;
}

/**
 * The id of the current user from the app's hook, or null with no hook.
 *
 * @server
 */
export function currentUser(): string | null {
  return hooks.currentUserId ? settle(hooks.currentUserId()) ?? null : null;
}

/**
 * Throws unless the app's `authorize` hook allows the current session to
 * take the action. The hook's answer is waited for, so a hook that reads
 * the database refuses before anything is read or written. Returns the
 * current user's id.
 *
 * @server
 */
export function authorize(action: DiscussAction, about: Omit<DiscussRequest, "userId">): string | null {
  if (!hooks.authorize) {
    throw new ForbiddenError(
      "@elements/community-discuss: pass an authorize function to communityDiscuss.configure() to allow access.",
    );
  }

  const userId = currentUser();

  settle(hooks.authorize(action, { ...about, userId }));

  return userId;
}

/**
 * Whether the app's `authorize` hook allows the action. A page asks it to
 * decide what to show, such as the reply box, after its own action was
 * authorized.
 *
 * @server
 */
export function allowed(action: DiscussAction, about: Omit<DiscussRequest, "userId">): boolean {
  try {
    authorize(action, about);

    return true;
  } catch (err) {
    if (err instanceof ForbiddenError) {
      return false;
    }

    throw err;
  }
}

/**
 * The current user's id after the Post action was authorized. A visitor who
 * is not signed in cannot post, whatever the hook answered.
 *
 * @server
 */
export function authorizePoster(action: DiscussAction, about: Omit<DiscussRequest, "userId">): string {
  const userId = authorize(action, about);

  if (userId === null) {
    throw new ForbiddenError("Sign in to take part.");
  }

  return userId;
}
