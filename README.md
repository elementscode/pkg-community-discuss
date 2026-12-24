# @elements/community-discuss

A community forum, or discussion board, for an app: categories, threads, replies one level deep,
reactions, following a thread, moderation and search. It adds six pages and
the body of one email. It has no users table: the app's hooks say who the
current person is and how a person is shown.

A thread's body and a reply are Markdown. They are stored as typed and
rendered by the Markdown renderer of `@elements/ui`, which shows HTML in the
text as text.

## Integration

### Install

```bash Terminal
elements install @elements/community-discuss
```

### Config Keys

No key must be set. The one key, `pageSize`, has a working default and is
listed under Configuration.

### Setup

```ts setup/packages.ts
import * as communityDiscuss from "@elements/community-discuss";

communityDiscuss.configure({}, {
  authorize: () => true,
  currentUserId: () => "5c1e7a9b-3d2f-4b6a-9e8c-7f0a1b2c3d4e",
});
```

`authorize` returns `true` to allow an action. This one lets every visitor
read, post and moderate. `currentUserId` returns the id of the person who
posts, a UUID. A visitor with no id cannot post, so this app posts as one
fixed person. Hooks below reads the signed-in person from `@elements/auth`.

### Routes

These four pages work by themselves: the discussions page, the page of one
thread, the new thread page and the categories page. A thread is posted in a
category, and a moderator adds the first category on the categories page.

```ts index.ts
import discussions from "#app/pages/discussions";
import newThread from "#app/pages/new-thread";
import categories from "#app/pages/categories";
import thread from "#app/pages/thread";

app.route("/community", discussions);
app.route("/community/new", newThread);
app.route("/community/categories", categories);
app.route("/community/threads/:id", thread);
```

```ts app/pages/discussions/index.ts
import { Request, Response } from "@elements/app";
import load from "@elements/community-discuss/pages/discussions";
import html from "./template";

export default function route(req: Request, res: Response) {
  return new html({ data: load(req, res) });
}
```

```ehtml app/pages/discussions/template.ehtml
import "#app/shared/styles/page.css";
import type { DiscussionsData } from "@elements/community-discuss/pages/discussions";
import { Discussions } from "@elements/community-discuss/pages/discussions/template";

<html lang="en" (data: DiscussionsData)>
  <head>
    <title>{data.title}</title>
  </head>
  <body>
    <Discussions
      {data}
      links={{
        discussions: "/community",
        thread: (id) => `/community/threads/${id}`,
        newThread: "/community/new",
        categories: "/community/categories",
        category: null,
        search: null,
        signIn: null,
      }}
    />
  </body>
</html>
```

```ts app/pages/thread/index.ts
import { Request, Response } from "@elements/app";
import load from "@elements/community-discuss/pages/thread";
import html from "./template";

export default function route(req: Request, res: Response) {
  return new html({ data: load(req, res) });
}
```

```ehtml app/pages/thread/template.ehtml
import "#app/shared/styles/page.css";
import type { ThreadData } from "@elements/community-discuss/pages/thread";
import { Thread } from "@elements/community-discuss/pages/thread/template";

<html lang="en" (data: ThreadData)>
  <head>
    <title>{data.title}</title>
  </head>
  <body>
    <Thread
      {data}
      links={{
        discussions: "/community",
        category: null,
        signIn: null,
      }}
    />
  </body>
</html>
```

```ts app/pages/new-thread/index.ts
import { Request, Response } from "@elements/app";
import load from "@elements/community-discuss/pages/new-thread";
import html from "./template";

export default function route(req: Request, res: Response) {
  return new html({ data: load(req, res) });
}
```

```ehtml app/pages/new-thread/template.ehtml
import "#app/shared/styles/page.css";
import type { NewThreadData } from "@elements/community-discuss/pages/new-thread";
import { NewThread } from "@elements/community-discuss/pages/new-thread/template";

<html lang="en" (data: NewThreadData)>
  <head>
    <title>{data.title}</title>
  </head>
  <body>
    <NewThread
      {data}
      links={{
        discussions: "/community",
        thread: (id) => `/community/threads/${id}`,
      }}
    />
  </body>
</html>
```

```ts app/pages/categories/index.ts
import { Request, Response } from "@elements/app";
import load from "@elements/community-discuss/pages/categories";
import html from "./template";

export default function route(req: Request, res: Response) {
  return new html({ data: load(req, res) });
}
```

```ehtml app/pages/categories/template.ehtml
import "#app/shared/styles/page.css";
import type { CategoriesData } from "@elements/community-discuss/pages/categories";
import { Categories } from "@elements/community-discuss/pages/categories/template";

<html lang="en" (data: CategoriesData)>
  <head>
    <title>{data.title}</title>
  </head>
  <body>
    <Categories
      {data}
      links={{
        discussions: "/community",
        category: null,
      }}
    />
  </body>
</html>
```

The other two pages are written the same way:

- `app.route("/community/c/:slug", category)` with `<Category>`, whose links
  are `discussions`, `category`, `thread`, `search`, `newThread` and
  `signIn`. Its path replaces each `category: null`.
- `app.route("/community/search", search)` with `<Search>`, whose links are
  `discussions`, `thread` and `category`. Its path replaces `search: null`.

The path of the app's sign-in page replaces `signIn: null`.

### Menu

| Path | Label | Icon |
|---|---|---|
| `/community` | Discussions | `message-square` |
| `/community/categories` | Discussion Categories | `folder` |

### Hooks

With `@elements/auth` installed, three hooks say who is signed in, how each
person is shown and who moderates. Anyone reads, a signed-in person posts,
and a person with the `staff` role moderates:

```ts setup/packages.ts
import * as auth from "@elements/auth";
import * as communityDiscuss from "@elements/community-discuss";
import { CommunityDiscussAction } from "@elements/community-discuss/models";

communityDiscuss.configure({}, {
  authorize: (action) => {
    if (action === CommunityDiscussAction.Read) {
      return true;
    }

    const user = auth.currentUser();

    if (user === undefined) {
      return false;
    }

    return action === CommunityDiscussAction.Post || user.roles.includes("staff");
  },
  currentUserId: () => auth.currentUser()?.id ?? null,
  user: (userId) => {
    const user = auth.findUser(userId);

    return user ? { name: user.name || user.email } : null;
  },
});
```

With `@elements/community-issues` installed, a post that says `#12` shows
issue 12 as a link with its title and status, and the issue's timeline names
the thread. The SaaS scaffold's two hooks are `issueReferences` and
`noteIssueMention` in `apps/saas/app/shared/community.ts`, passed as
`references` and `onReferenced`.

The SaaS scaffold shows this package in a full app:
`apps/saas/setup/packages.ts` and
`apps/saas/app/pages/community/discussions/template.ehtml`.

## Tables

Schema `communityDiscuss`. Every table has `createdAt` and `updatedAt`. A
column that ends in `UserId` is the id of one of the app's users, a `uuid`
with no foreign key.

| Table | One row is | Columns |
|---|---|---|
| `categories` | a group of threads | `id`, `name`, `slug`, `description`, `position`, `archivedAt` |
| `threads` | one discussion | `id`, `categoryId`, `authorUserId`, `title`, `body`, `pinned`, `locked`, `editedAt`, `removedAt`, `removedByUserId`, `removedReason`, `lastActivityAt`, `searchVector` |
| `replies` | an answer to a thread or to a top-level reply | `id`, `threadId`, `parentReplyId`, `authorUserId`, `body`, `editedAt`, `removedAt`, `removedByUserId`, `removedReason`, `searchVector` |
| `reactions` | one person's reaction to a thread or a reply | `id`, `threadId`, `replyId`, `userId`, `kind` |
| `subscriptions` | one person following a thread | `threadId`, `userId` |
| `referenceNotices` | a reference the app was told about | `id`, `threadId`, `replyId`, `token` |

`threads.lastActivityAt` is the instant of the thread's latest reply, stored
because every list sorts by it. `searchVector` is generated from the title
and the body. An archived category keeps its threads and its page, takes no
new thread, and is left out of the tabs and of the new thread page.

The database holds these rules: a reply and the reply it answers are in one
thread, a reply answers only a top-level reply, a removal has its instant and
its person together, a person leaves each reaction once on a post, and a
category with threads cannot be deleted.

## Enums

| TypeScript enum | Postgres type | Values |
|---|---|---|
| `ReactionKind` | `communityDiscuss.reactionKind` | `thumbsUp`, `thumbsDown`, `laugh`, `hooray`, `confused`, `heart`, `rocket`, `eyes` |

## Configuration

`configure(opts?: DiscussOptions, hooks?: DiscussHooks): void`

| Option | Type | Default | What it sets |
|---|---|---|---|
| `pageSize` | `number` | `25` | How many threads a page of a list shows. |

The app's section is `communityDiscuss: { pageSize: 25 }`, passed as
`config.communityDiscuss`.

## Hooks

Each hook may return a promise, and the package awaits it.

| Hook | Type | What it does |
|---|---|---|
| `authorize` | `(action: CommunityDiscussAction, about: DiscussRequest) => boolean \| Promise<boolean>` | Returns `true` to allow the action. Any other answer, and no hook, refuses. The hook may throw an `AuthError` so the app sends a visitor to sign in. |
| `currentUserId` | `() => string \| null \| Promise<string \| null>` | The id of the current person, or null for a visitor. A visitor never posts, even when `authorize` returns `true` for `Post`. |
| `user` | `(userId: string) => DiscussUser \| null \| undefined \| Promise<DiscussUser \| null \| undefined>` | The `{ name, avatarUrl?, badge? }` of a person. An id the hook does not know is shown as "Member". |
| `onThreadCreated` | `(thread: Thread) => unknown` | Called inside the transaction that writes the thread. A throw undoes the thread. |
| `onReplied` | `(reply: Reply, thread: Thread, followerUserIds: string[]) => unknown` | Called inside the transaction that writes the reply. `followerUserIds` is the people who follow the thread, without the author of the reply. |
| `references` | `(text: string) => Reference[] \| Promise<Reference[]>` | Given the Markdown of one post, returns `{ token, url, title, state?, variant? }` for each token it knows, such as `#12`. The thread page links each token and lists each reference under the post. The page calls the hook on each load and stores no reference. |
| `onReferenced` | `(reference: Reference, from: ReferenceSource) => unknown` | Called once for each reference of each post, on the write that adds the reference, inside that transaction. `from` is `{ threadId, replyId, title, byUserId }`, and `replyId` is null for the thread's own body. |

```ts
interface DiscussRequest {
  userId: string | null;  // from currentUserId
  operation: string;      // "createThread", "postReply", "thread page"
  categoryId?: string;
  threadId?: string;
  replyId?: string;
  title?: string;         // what is being posted
  body?: string;
}
```

## Permissions

| `CommunityDiscussAction` | Functions that ask for it |
|---|---|
| `Read` | The `discussions`, `category`, `thread` and `search` pages, `refreshThread`. |
| `Post` | The `new-thread` page, `createThread`, `postReply`, `editThread`, `editReply`, `removePost`, `react`, `followThread`. |
| `Moderate` | The `categories` page, `pinThread`, `lockThread`, `restorePost`, `saveCategory`, `removeCategory`, `refreshCategories`, `archiveCategory`, `moveCategory`, and editing or removing another person's post. |

The package has no rate limit and no spam filter. The `authorize` hook is
given the person, the operation, and the title and body being posted. A hook
that throws a `ForbiddenError` with a message of its own refuses the post,
and the page shows that message under the reply box.

A removed post keeps its row. A removed reply keeps its place in the thread
and shows "This reply was removed.", and its text is sent to no browser. A
removed thread is left out of the lists and the search, and its page is not
found, except by its author and by moderators. A locked thread takes replies
only from moderators.

## Exports

`@elements/community-discuss` exports `configure`, the types and enums of
`./models`, and these functions, which check no access and take the acting
person as an argument.

| Function | What it does |
|---|---|
| `recordCategory(input)` | Adds a category, or with an id changes it. |
| `deleteCategory(id)` | Deletes a category that has no threads. |
| `listCategories(includeArchived?)` | The categories in use, each with its thread count and latest activity. With `true`, archived ones too. |
| `categoryRows()` | Every category as the categories page lists it. |
| `setCategoryArchived(id, archived)` | Archives a category, or puts it back in use. |
| `reorderCategories(ids)` | Lists the categories in the order of the ids. |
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
| `searchThreads(words, page?, pageSize?)` | Postgres full-text search over titles, bodies and replies, in the `english` configuration. Quotes find a phrase and a minus leaves a word out. |
| `replyNotificationData(reply, thread, { replyUrl, threadUrl })` | The data of the reply notification email, with the two URLs the app built. |
| `replyFragment(replyId)` | `#reply-` and the reply's id: the place of a reply on the thread's page. |
| `pageQuery(page, words?)` | The link to a page of a list as a query, `?page=2` or `?q=logs&page=2`. |

The pages call these `@rpc` functions. Each asks `authorize` first and acts
as the current person.

| Function | Action |
|---|---|
| `createThread({ categoryId, title, body })` returns the thread's id | `Post` |
| `postReply({ threadId, parentReplyId, body })` | `Post` |
| `editThread(threadId, { title, body })`, `editReply(replyId, body)` | `Post`, own post, or `Moderate` |
| `removePost(threadId, replyId, reason)` | `Post`, own post, or `Moderate` |
| `restorePost(threadId, replyId)` | `Moderate` |
| `pinThread(threadId, pinned)`, `lockThread(threadId, locked)` | `Moderate` |
| `react(threadId, replyId, kind)`, `followThread(threadId, following)` | `Post` |
| `saveCategory(input)`, `removeCategory(categoryId)` | `Moderate` |
| `refreshCategories()`, `archiveCategory(categoryId, archived)`, `moveCategory(categoryId, by)` | `Moderate` |
| `refreshThread(threadId)` | `Read` |

## Pages

Each template takes `data`, which the page's `load(req, res)` returns, and
`links`. A links member typed `| null` accepts `null` for a page the app does
not have. The template then shows a name as text with no link and draws no
button, tab or search box that leads to that page.

| Folder | Tag | Data type | Reads |
|---|---|---|---|
| `discussions` | `<Discussions>` | `DiscussionsData` | `query.page` |
| `category` | `<Category>` | `CategoryData` | `params.slug`, `query.page` |
| `thread` | `<Thread>` | `ThreadData` | `params.id`, a UUID |
| `new-thread` | `<NewThread>` | `NewThreadData` | `query.category`, a slug. `load` throws an `AuthError` for a visitor who is not signed in. |
| `search` | `<Search>` | `SearchData` | `query.q`, `query.page` |
| `categories` | `<Categories>` | `CategoriesData` | nothing |

`discussions`, `search`, `newThread`, `categories` and `signIn` are a
`string`. `thread` is `(id: string) => string` and `category` is
`(slug: string) => string`.

| Links type | Required | Accepts `null` |
|---|---|---|
| `DiscussionsLinks` | `discussions`, `thread`, `newThread` | `category`, `search`, `categories`, `signIn` |
| `CategoryLinks` | `discussions`, `category`, `thread`, `newThread` | `search`, `signIn` |
| `ThreadLinks` | `discussions` | `category`, `signIn` |
| `NewThreadLinks` | `discussions`, `thread` | |
| `SearchLinks` | `discussions`, `thread` | `category` |
| `CategoriesLinks` | `discussions` | `category` |

The wrapper of a category's page ends its `newThread` link with
`?category=` and `data.slug`, and the new thread page then opens with that
category chosen. A renamed category keeps its slug.

The thread page listens on a channel for its own thread. When anybody
replies, edits, reacts or moderates, every open page of that thread reads the
posts again.

## Emails

The package sends no email. It exports the body of one email as a template
with no `<html>`, and the app sends it from `onReplied` in its own `@email`
template. The app builds both URLs from `getAppUrl()` and the route of its
thread page.

| Template | Import | Data function | For |
|---|---|---|---|
| `<ReplyNotificationBody>` | `@elements/community-discuss/emails/reply-notification/template` | `replyNotificationData(reply, thread, urls)` | A person who follows a thread, when somebody replies to it. |

```ts
interface ReplyNotificationData {
  subject: string;      // "New reply in" and the thread's title
  threadTitle: string;
  authorName: string;   // from the user hook
  excerpt: string;      // the start of the reply, at most 600 characters
  replyUrl: string;     // the thread page's URL and replyFragment(reply.id)
  threadUrl: string;    // the thread page's URL
}
```

`onReplied` is called inside the transaction that adds the reply, so the
SaaS scaffold schedules a job in the hook, and the job sends after the reply
is committed: `apps/saas/app/jobs/send-reply-notification.ts`.

## Tests

`elements test` runs the package's tests.
