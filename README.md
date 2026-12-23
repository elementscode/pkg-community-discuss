# @elements/community-discuss

A discussion board for an app: categories, threads, replies one level deep,
reactions, following a thread, moderation and search. It adds five pages the
app renders in its own layout. It has no users table. The app says who the
current person is and how a person is shown, through hooks.

A thread's body and a reply are Markdown. They are stored as the text the
person wrote and rendered by the Markdown renderer of `@elements/ui`, which
lets HTML through only from a list of safe tags and attributes, so a post
cannot run script in the page of the person who reads it.

## Install

```bash Terminal
elements install @elements/community-discuss
```

The build applies the package's one migration, which creates the
`communityDiscuss` schema.

## Tables

| Table | One row is | Columns |
|---|---|---|
| `communityDiscuss.categories` | a group of threads | `id`, `createdAt`, `name`, `slug`, `description`, `position` |
| `communityDiscuss.threads` | one discussion | `id`, `createdAt`, `categoryId`, `authorUserId`, `title`, `body`, `pinned`, `locked`, `editedAt`, `removedAt`, `removedByUserId`, `removedReason`, `lastActivityAt`, `searchVector` |
| `communityDiscuss.replies` | an answer to a thread or to a top-level reply | `id`, `createdAt`, `threadId`, `parentReplyId`, `authorUserId`, `body`, `editedAt`, `removedAt`, `removedByUserId`, `removedReason`, `searchVector` |
| `communityDiscuss.reactions` | one person's reaction to a thread or a reply | `id`, `createdAt`, `threadId`, `replyId`, `userId`, `kind` |
| `communityDiscuss.subscriptions` | one person following a thread | `threadId`, `userId`, `createdAt` |
| `communityDiscuss.referenceNotices` | a reference the app was told about | `id`, `createdAt`, `threadId`, `replyId`, `token` |

A column that ends in `UserId` holds the id of one of the app's users. It is a
plain `uuid` with no foreign key, because the users are the app's.

`threads.lastActivityAt` is the instant of the thread's latest reply. It is
stored, although the replies give it, because every list sorts by it. The
function that adds a reply sets it in the reply's transaction. Reply counts and
the last person to reply are computed by the query that lists the threads.
`searchVector` is a column the database generates from the title and body.

The database holds these rules itself: a reply and the reply it answers are in
one thread, a reply answers only a top-level reply, a removal has its instant
and its person together, a person leaves each reaction once on a post, and a
category with threads cannot be deleted.

## Enums

| TypeScript | Postgres type | Values |
|---|---|---|
| `ReactionKind` | `communityDiscuss.reactionKind` | `thumbsUp`, `thumbsDown`, `laugh`, `hooray`, `confused`, `heart`, `rocket`, `eyes` |
| `DiscussAction` | none, it is passed to `authorize` | `Read`, `Post`, `Moderate` |

## Configure

Call `configure` in the app's `setup/packages.ts`.

```ts setup/packages.ts
import config from "#config";
import { session } from "@elements/app";
import * as discuss from "@elements/community-discuss";
import * as identity from "@elements/identity";

function currentUserId(): string | null {
  return session.isLoggedIn() ? session.userId() : null;
}

discuss.configure(config.communityDiscuss, {
  currentUserId,

  // Returns true to allow. Anything else refuses.
  authorize: (action, about) => {
    // Anybody reads, signed in or not.
    if (action === discuss.DiscussAction.Read) {
      return true;
    }

    if (about.userId === null) {
      return false;
    }

    if (action === discuss.DiscussAction.Moderate) {
      return identity.hasRole(about.userId, "moderator");
    }

    return true;
  },

  user: (userId) => {
    const user = identity.findUser(userId);

    return user ? { name: user.name, badge: identity.hasRole(userId, "staff") ? "Staff" : null } : null;
  },

  onReplied: (reply, thread, followerUserIds) => {
    for (const userId of followerUserIds) {
      sendReplyEmail(userId, thread, reply);
    }
  },
});
```

`identity.hasRole` and `identity.findUser` stand for whatever the app's user
package exports. `sendReplyEmail` is the app's own function.

### Options

```ts
interface DiscussOptions {
  path?: string;        // where the app routes the pages, "/discussions" by default
  signInPath?: string;  // the app's sign-in page, "/signin" by default
  siteUrl?: string;     // "https://example.com": starts the URLs given to hooks, "" by default
  pageSize?: number;    // threads on a page of a list, 25 by default
}
```

### Hooks

Every hook may return a promise, and the package waits for it.

```ts
interface DiscussHooks {
  authorize?: (action: DiscussAction, about: DiscussRequest) => boolean | Promise<boolean>;
  currentUserId?: () => string | null | Promise<string | null>;
  user?: (userId: string) => DiscussUser | null | undefined | Promise<DiscussUser | null | undefined>;
  onThreadCreated?: (thread: Thread) => unknown;
  onReplied?: (reply: Reply, thread: Thread, followerUserIds: string[]) => unknown;
  references?: (text: string) => Reference[] | Promise<Reference[]>;
  onReferenced?: (reference: Reference, from: ReferenceSource) => unknown;
}

interface DiscussRequest {
  userId: string | null;  // from currentUserId
  operation: string;      // "createThread", "postReply", "thread page"
  categoryId?: string;
  threadId?: string;
  replyId?: string;
  title?: string;         // what is being posted
  body?: string;
}

interface DiscussUser {
  name: string;
  avatarUrl?: string | null;
  badge?: string | null;
}
```

- `authorize` must return `true` to allow the action. `false`, no return
  value, any other value and a thrown error all refuse, and so does a missing
  hook. The package allows nothing on its own: a visitor who is not signed in
  reads only because the app's hook returns `true` for `DiscussAction.Read`
  when `about.userId` is null. The hook may throw an `AuthError` so the app
  sends a visitor to sign in.
- `currentUserId` returns null for a visitor who is not signed in. A visitor
  never posts, even when `authorize` returns `true` for `Post`.
- `user` is the only thing the package knows about a person. An id the hook
  does not know is shown as "Member".
- `onThreadCreated` and `onReplied` are called inside the transaction that
  writes the row. A throw rolls the row back. `followerUserIds` is the people
  who follow the thread, without the author of the reply.
- `references` and `onReferenced` are in "References to Other Packages" below.

### Actions

| Action | Functions that ask for it |
|---|---|
| `DiscussAction.Read` | the `discussions`, `category`, `thread` and `search` pages, `refreshThread` |
| `DiscussAction.Post` | the `new-thread` page, `createThread`, `postReply`, `editThread`, `editReply`, `removePost`, `react`, `followThread` |
| `DiscussAction.Moderate` | `pinThread`, `lockThread`, `restorePost`, `saveCategory`, `removeCategory`, and editing or removing another person's post |

### Rate Limits and Spam

The package has no rate limit and no spam filter. Both belong in the app's
`authorize` hook, which is given the person, the operation, and the title and
body being posted, before anything is written:

```ts
authorize: (action, about) => {
  if (action === discuss.DiscussAction.Post && about.body !== undefined) {
    if (postsInLastMinute(about.userId) >= 5) {
      throw new ForbiddenError("You are posting too fast. Try again in a minute.");
    }
  }

  return mayTakePart(action, about.userId);
},
```

A thrown `ForbiddenError` refuses with the app's own message, which the page
shows under the reply box. `mayTakePart` is the app's ordinary check, and it
returns `true` to allow.

## Pages

Each page is a `load(req, res)` function and a template with one `data`
attribute. The app writes the route and the `<html>` page around them.

| Folder | Tag | Data type | Route | Reads | Menu label | Icon |
|---|---|---|---|---|---|---|
| `discussions` | `<Discussions>` | `DiscussionsData` | `<path>` | `query.page` | Discussions | `message-square` |
| `category` | `<Category>` | `CategoryData` | `<path>/c/:slug` | `params.slug`, `query.page` | none, reached from the tabs | |
| `thread` | `<Thread>` | `ThreadData` | `<path>/threads/:id` | `params.id` | none | |
| `new-thread` | `<NewThread>` | `NewThreadData` | `<path>/new` | `query.category` | New thread | `plus` |
| `search` | `<Search>` | `SearchData` | `<path>/search` | `query.q`, `query.page` | Search | `search` |

Route `<path>/new` and `<path>/search` before `<path>/c/:slug` and
`<path>/threads/:id`.

```ts app/pages/discussions/thread/index.ts
import { Request, Response } from "@elements/app";
import load from "@elements/community-discuss/pages/thread";
import html from "./template";

export default function route(req: Request, res: Response) {
  return new html({ data: load(req, res) });
}
```

```ehtml app/pages/discussions/thread/template.ehtml
import "#app/shared/styles/page.css";
import type { ThreadData } from "@elements/community-discuss/pages/thread";
import { Thread } from "@elements/community-discuss/pages/thread/template";
import { SiteLayout } from "#app/shared/templates/site-layout";

<html lang="en" (data: ThreadData)>
  <head>
    <title>{data.title}</title>
  </head>
  <body>
    <SiteLayout>
      <Thread {data} />
    </SiteLayout>
  </body>
</html>
```

The app's stylesheet import is the first line of the page. The package's CSS
is in the `templates` layer of `@elements/ui`, and the layers are ranked by
the stylesheet that names them first, so `@elements/ui` has to load before the
package's template.

```ts index.ts
app.route("/discussions", discussions);
app.route("/discussions/new", newThread);
app.route("/discussions/search", search);
app.route("/discussions/c/:slug", category);
app.route("/discussions/threads/:id", thread);
```

The thread page listens on a channel for its own thread. When anybody replies,
edits, reacts or moderates, every open page of that thread reads the posts
again, so a reply appears without a reload.

A visitor who is not signed in sees every page that `authorize` allows `Read`
for. The reply box is replaced by a link to `signInPath`.

## Exports

`@elements/community-discuss` exports `configure`, the types and enums of
`./models`, and these functions. The functions in the first table check no
access and take the acting person as an argument. An app calls them from a
seed, a job or an API route.

| Function | What it does |
|---|---|
| `recordCategory(input)` | Adds a category, or with an id changes it. |
| `deleteCategory(id)` | Deletes a category that has no threads. |
| `listCategories()` | Every category with its thread count and latest activity. |
| `findCategory(id)`, `findCategoryBySlug(slug)` | One category, or a `NotFoundError`. |
| `recordThread({ categoryId, authorUserId, title, body })` | Starts a thread. The author follows it. |
| `recordReply({ threadId, parentReplyId?, authorUserId, body })` | Adds a reply and sets the thread's `lastActivityAt`. |
| `updateThread(id, { title, body }, byUserId)`, `updateReply(id, body, byUserId)` | Changes the text and sets `editedAt`. |
| `moveThread(id, categoryId)` | Moves a thread to another category. |
| `setPinned(id, pinned)`, `setLocked(id, locked)` | Pins or locks a thread. |
| `removeThread(id, byUserId, reason?)`, `restoreThread(id)` | Removes a thread and puts it back. |
| `removeReply(id, byUserId, reason?)`, `restoreReply(id)` | Removes a reply and puts it back. |
| `listThreads(filter?)`, `countThreads(filter?)` | The threads of a list: pinned first, then latest activity. |
| `findThread(id)`, `findReply(id)`, `listReplies(threadId)` | Rows by id. |
| `follow(threadId, userId)`, `unfollow(threadId, userId)`, `isFollowing(threadId, userId)`, `followers(threadId)` | Who follows a thread. |
| `toggleReaction(threadId, replyId, userId, kind)`, `reactionCounts(threadId, viewerUserId)` | Reactions. |
| `searchThreads(words, page?, pageSize?)` | Full-text search over titles, bodies and replies. |
| `threadUrl(threadId, replyId?)` | The URL of a thread or of one reply. |

These are the `@rpc` functions the pages call. Each asks `authorize` first and
acts as the current person.

| Function | Action |
|---|---|
| `createThread({ categoryId, title, body })` returns the thread's URL | `Post` |
| `postReply({ threadId, parentReplyId, body })` | `Post` |
| `editThread(threadId, { title, body })`, `editReply(replyId, body)` | `Post`, own post, or `Moderate` |
| `removePost(threadId, replyId, reason)` | `Post`, own post, or `Moderate` |
| `restorePost(threadId, replyId)` | `Moderate` |
| `pinThread(threadId, pinned)`, `lockThread(threadId, locked)` | `Moderate` |
| `react(threadId, replyId, kind)`, `followThread(threadId, following)` | `Post` |
| `saveCategory(input)`, `removeCategory(categoryId)` | `Moderate` |
| `refreshThread(threadId)` | `Read` |

The package has no page for managing categories. Add them with
`recordCategory` in a seed or a migration script, or call `saveCategory` from
a page of the app.

## Search

`searchThreads` uses Postgres full-text search with the `english`
configuration. The words are read as a search engine reads them: quotes find a
phrase and a minus leaves a word out. A match in a title ranks above a match
in a body, and a thread is returned once with the words around its strongest
match. Removed threads and removed replies are not searched.

## Moderation

A person with `DiscussAction.Moderate` can:

- **Remove a post.** The row stays with `removedAt`, `removedByUserId` and an
  optional `removedReason`. A removed reply keeps its place in the thread and
  shows "This reply was removed." with the reason. Its text is not sent to the
  browser of anybody, moderators included. A removed reply with no replies
  under it is hidden from everybody but moderators.
- **Remove a thread.** The lists and the search leave it out. Its page is not
  found, except by its author and by moderators, who see it marked Removed
  with no text.
- **Restore** a removed thread or reply from the same page.
- **Edit** anybody's post. The post is marked "edited".
- **Pin** a thread, which lists it before the others, and **lock** a thread,
  which stops new replies from everybody but moderators.

The author of a post can edit and remove their own post. Nobody else can
without `Moderate`.

To block a person, refuse them in `authorize`. To hold a new member's first
posts for review, or to filter links, check `about.body` in `authorize` and
throw.

## References to Other Packages

A post can refer to a row of another package by a token, such as `#12` for an
issue. The package does not know what a token means. The app's `references`
hook is given the Markdown of one post and returns what it found:

```ts
interface Reference {
  token: string;    // "#12", as written
  url: string;      // "/issues/12" or an http or https URL
  title: string;
  state?: string;   // "Open", shown as a badge
  variant?: "neutral" | "info" | "success" | "warning" | "danger" | "accent";
}
```

The thread page calls the hook when it renders, for the person who is
looking. It links each token in the text, outside code, and lists each
reference under the post with its title and state. Nothing the hook returns is
stored, so a title or a state that changes is current on the next load, and a
reference the hook leaves out for a person stays plain text for that person.

`onReferenced(reference, from)` is called once for each reference of each
post, when the post is added or when an edit adds the reference, inside the
transaction that writes the post. `from` is `{ threadId, replyId, title, url,
byUserId }`.

These two hooks connect the board to `@elements/community-issues`. The
`references` hook asks the issues package about each `#number` in the text,
for the person who is looking, and `onReferenced` adds a "mentioned in" event
to the issue's timeline:

```ts setup/packages.ts
references: (text) => {
  const found: discuss.Reference[] = [];

  for (const match of text.matchAll(/#(\d+)/g)) {
    const reference = issues.referenceFor(Number(match[1]), viewer());

    if (reference !== null) {
      found.push(reference);
    }
  }

  return found;
},
onReferenced: (reference, from) => {
  issues.noteMention(Number(reference.token.slice(1)), from);
},
```

`viewer()` is the app's function that returns `{ userId, staff }` for the
current session. The loop is a `for`, not a `map`, because `referenceFor`
reads the database and the build waits for a call in a loop.

## What Is Not Included

- A page for managing categories, and moving a thread from the page
  (`moveThread` is exported).
- Email. The `onThreadCreated` and `onReplied` hooks are where an app sends
  it.
- Read state, votes and accepted answers.
