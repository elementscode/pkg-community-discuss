import { AuthError, ForbiddenError, NotFoundError } from "@elements/app";
import {
  CommunityDiscussAction,
  DiscussRequest,
  DiscussUser,
  Reference,
  ReferenceSource,
  Reply,
  Thread,
} from "./models";

/**
 * Plain values from the app's config.jsoc, passed as `config.communityDiscuss`.
 */
export interface DiscussOptions {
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
   * Decides whether the current session may take an action. It returns
   * `true` to allow. Anything else refuses: `false`, no value, or a thrown
   * error. Every page's load function and every `@rpc` function calls it
   * first with the action and what the action is about. With no `authorize`
   * passed, they refuse. The package allows nothing on its own: a visitor
   * who is not signed in reads only when this hook returns `true` for
   * `CommunityDiscussAction.Read` with a null `userId`. A hook may throw an
   * `AuthError` to send a visitor to sign in. A rate limit or a spam check
   * goes here.
   */
  authorize?: (action: CommunityDiscussAction, about: DiscussRequest) => boolean | Promise<boolean>;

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
   * without the reply's author. An app sends its notification email here:
   * it builds the two addresses the email links to from `getAppUrl()` and
   * its own route of the thread page, and passes them to
   * `replyNotificationData(reply, thread, urls)`. Called inside the
   * transaction that adds the reply.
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
  pageSize: 25,
};

/*
 * The actions the app's hook is asked about for a visitor who is not signed
 * in. Read is the one: whether the public reads a forum is the app's choice,
 * so the hook is asked with a null userId and allows or refuses. Post and
 * Moderate write as a person, so the package refuses them for nobody before
 * the hook is asked.
 */
const PUBLIC_ACTIONS: CommunityDiscussAction[] = [CommunityDiscussAction.Read];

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
 * The id of the current user from the app's hook, or null with no hook.
 *
 * @server
 * @redirect to=currentUserAsync
 */
export function currentUser(): string | null {
  throw new Error("@elements/community-discuss: currentUser() is called through currentUserAsync().");
}

/** @server */
export async function currentUserAsync(): Promise<string | null> {
  if (!hooks.currentUserId) {
    return null;
  }

  return (await hooks.currentUserId()) ?? null;
}

/**
 * Throws unless the app's `authorize` hook returns `true` for the action.
 * The hook's answer is waited for, so a hook that reads the database
 * refuses before anything is read or written. No hook, `false`, no value
 * and any other value all refuse. An error the hook throws, such as an
 * `AuthError` that sends a visitor to sign in, is thrown on unchanged.
 * Returns the current user's id.
 *
 * @server
 * @redirect to=authorizeAsync
 */
export function authorize(action: CommunityDiscussAction, about: Omit<DiscussRequest, "userId">): string | null {
  throw new Error("@elements/community-discuss: authorize() is called through authorizeAsync().");
}

/** @server */
export async function authorizeAsync(
  action: CommunityDiscussAction,
  about: Omit<DiscussRequest, "userId">,
): Promise<string | null> {
  if (!hooks.authorize) {
    throw new ForbiddenError(
      "@elements/community-discuss: pass an authorize function to communityDiscuss.configure() to allow access.",
    );
  }

  const userId = await currentUserAsync();

  // Nobody is signed in: the package refuses every action but reading with
  // the error a missing sign in gives, which the app answers with its
  // sign-in page, and the hook is not asked.
  if (userId === null && !PUBLIC_ACTIONS.includes(action)) {
    throw new AuthError();
  }

  if ((await hooks.authorize(action, { ...about, userId })) !== true) {
    throw new ForbiddenError();
  }

  return userId;
}

/**
 * Whether the app's `authorize` hook returns `true` for the action. A page
 * asks it to decide what to show, such as the reply box, after its own
 * action was authorized. Only `true` is yes: a refusal, and an `AuthError`
 * the hook throws for a visitor, are both no.
 *
 * @server
 * @redirect to=allowedAsync
 */
export function allowed(action: CommunityDiscussAction, about: Omit<DiscussRequest, "userId">): boolean {
  throw new Error("@elements/community-discuss: allowed() is called through allowedAsync().");
}

/** @server */
export async function allowedAsync(
  action: CommunityDiscussAction,
  about: Omit<DiscussRequest, "userId">,
): Promise<boolean> {
  try {
    await authorizeAsync(action, about);

    return true;
  } catch (err) {
    if (err instanceof ForbiddenError || err instanceof AuthError) {
      return false;
    }

    throw err;
  }
}

/**
 * The current user's id after the action was authorized. A visitor who is
 * not signed in cannot post, whatever the hook answered.
 *
 * @server
 */
export function authorizePoster(action: CommunityDiscussAction, about: Omit<DiscussRequest, "userId">): string {
  const userId = authorize(action, about);

  if (userId === null) {
    throw new ForbiddenError();
  }

  return userId;
}

/**
 * Asks the hook for Read about a stored row, after the action was
 * authorized with no row. A refusal here is a NotFoundError with the
 * message a missing row gives, so a person the hook keeps a category from
 * gets one answer for a row of it and for an id no row has. An error the
 * hook throws that is not a ForbiddenError is thrown on unchanged. Returns
 * the current user's id.
 *
 * @server
 */
export function authorizeRead(about: Omit<DiscussRequest, "userId">, missing: string): string | null {
  try {
    return authorize(CommunityDiscussAction.Read, about);
  } catch (err) {
    if (err instanceof ForbiddenError) {
      throw new NotFoundError(missing);
    }

    throw err;
  }
}

/**
 * How the app's `user` hook shows a person, or null with no hook and for an
 * id the hook does not know.
 *
 * @server
 * @redirect to=userOfAsync
 */
export function userOf(userId: string): DiscussUser | null {
  throw new Error("@elements/community-discuss: userOf() is called through userOfAsync().");
}

/** @server */
export async function userOfAsync(userId: string): Promise<DiscussUser | null> {
  if (!hooks.user) {
    return null;
  }

  return (await hooks.user(userId)) ?? null;
}

/**
 * What a text refers to, from the app's `references` hook. With no hook
 * there are none.
 *
 * @server
 * @redirect to=findReferencesAsync
 */
export function findReferences(text: string): Reference[] {
  throw new Error("@elements/community-discuss: findReferences() is called through findReferencesAsync().");
}

/** @server */
export async function findReferencesAsync(text: string): Promise<Reference[]> {
  if (!hooks.references) {
    return [];
  }

  return (await hooks.references(text)) ?? [];
}

/**
 * Calls the app's `onThreadCreated` hook, when one was passed.
 *
 * @server
 * @redirect to=reportThreadCreatedAsync
 */
export function reportThreadCreated(thread: Thread): void {
  throw new Error("@elements/community-discuss: reportThreadCreated() is called through reportThreadCreatedAsync().");
}

/** @server */
export async function reportThreadCreatedAsync(thread: Thread): Promise<void> {
  if (hooks.onThreadCreated) {
    await hooks.onThreadCreated(thread);
  }
}

/**
 * Calls the app's `onReplied` hook, when one was passed.
 *
 * @server
 * @redirect to=reportRepliedAsync
 */
export function reportReplied(reply: Reply, thread: Thread, followerUserIds: string[]): void {
  throw new Error("@elements/community-discuss: reportReplied() is called through reportRepliedAsync().");
}

/** @server */
export async function reportRepliedAsync(reply: Reply, thread: Thread, followerUserIds: string[]): Promise<void> {
  if (hooks.onReplied) {
    await hooks.onReplied(reply, thread, followerUserIds);
  }
}

/**
 * Calls the app's `onReferenced` hook, when one was passed.
 *
 * @server
 * @redirect to=reportReferencedAsync
 */
export function reportReferenced(reference: Reference, from: ReferenceSource): void {
  throw new Error("@elements/community-discuss: reportReferenced() is called through reportReferencedAsync().");
}

/** @server */
export async function reportReferencedAsync(reference: Reference, from: ReferenceSource): Promise<void> {
  if (hooks.onReferenced) {
    await hooks.onReferenced(reference, from);
  }
}
