![The discussions page: threads with their category, author, reply count and last reply, with search and a tab for each category.](.github/community-discuss.png)

# @elements/community-discuss

A community forum, or discussion board, for an app: categories, threads,
replies one level deep, reactions, following a thread, moderation and
search. It adds six pages and the body of one email. The app's hooks say who
the current person is and how a person is shown, so the forum uses the app's
own users. A thread's body and a reply are Markdown. A short list of plain HTML
tags in the text is drawn, any other tag is shown as text, and an image in
the text is shown as a link to its address.

Install [Elements](https://elements.dev), then add this package to your app:

```bash Terminal
elements install @elements/community-discuss
```

Or tell your agent to add `@elements/community-discuss` to your app.

## Integration

### Install

```bash Terminal
elements install @elements/community-discuss
```

### Config Keys

No key must be set. The one key, `pageSize`, is under Configuration.

### Setup

`authorize` and `currentUserId` are required. This call needs
`@elements/auth`: anyone reads, a user with the `member` role posts, and a
user with the `staff` role moderates.

```ts setup/packages.ts
import * as auth from "@elements/auth";
import * as communityDiscuss from "@elements/community-discuss";
import { CommunityDiscussAction } from "@elements/community-discuss/models";

communityDiscuss.configure({}, {
  authorize: (action) => {
    switch (action) {
      case CommunityDiscussAction.Read:
        return true;

      case CommunityDiscussAction.Post:
        auth.requireRoles(["member"]);

        return true;

      case CommunityDiscussAction.Moderate:
        auth.requireRoles(["staff"]);

        return true;

      default:
        return false;
    }
  },
  currentUserId: () => auth.currentUser()?.id ?? null,
  user: (userId) => {
    const user = auth.findUser(userId);

    return user ? { name: user.name || user.email } : null;
  },
});
```

For a visitor who is not signed in the package asks `authorize` about `Read`
alone, so the hook decides whether the public reads the forum. The package
refuses that visitor `Post` and `Moderate` with an `AuthError` before it asks
the hook.

### Routes

A thread is posted in a category, and a moderator adds the first category on
the categories page.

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
import "./style.css";
import type { DiscussionsData } from "@elements/community-discuss/pages/discussions";
import { Discussions } from "@elements/community-discuss/pages/discussions/template";

<html lang="en" (data: DiscussionsData)>
  <head><title>{data.title}</title></head>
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

```css app/pages/discussions/style.css
@import "#app/shared/styles/page.css";
```

Each other page is the same three files with its own folder, tag, data type
and `links`, all listed under Pages. `null` is passed for a page the app
does not have. The two optional pages are
`app.route("/community/c/:slug", category)` and
`app.route("/community/search", search)`.

### Menu

| Path | Label | Icon |
|---|---|---|
| `/community` | Discussions | `message-square` |
| `/community/categories` | Discussion Categories | `folder` |

### Hooks

The optional hooks are `onThreadCreated`, `onReplied`, `references` and
`onReferenced`: see Hooks. The package emails nobody. The app sends the
reply notification in `onReplied`.

`elements scaffold show saas` describes an app with
`@elements/community-discuss`.

### Sample Data

`elements run app/scripts/sample.ts` runs this file, and
`communityDiscuss.sample()` writes categories, threads, replies and reactions
by the sample users of `@elements/auth` in development only:

```ts app/scripts/sample.ts
import "../../setup";
import * as auth from "@elements/auth";
import * as communityDiscuss from "@elements/community-discuss";

async function main(): Promise<void> {
  const people = auth.sample();

  console.log(communityDiscuss.sample({ authors: people.all.map((user) => user.id) }));
  process.exit(0);
}

main();
```

## Exports

`@elements/community-discuss` exports `configure`, the types and enums of
`./models`, and these functions, which take the acting person as an argument.

| Function | Result | Access |
|---|---|---|
| `recordCategory({ name, slug?, description?, position?, id? })` | Adds a category, or with an `id` changes it. Left out, the slug is made from the name. | the caller authorizes |
| `deleteCategory(id)` | Deletes a category that has no threads. | the caller authorizes |
| `listCategories(includeArchived?)` | The categories in use, each with its thread count and latest activity. | the caller authorizes |
| `categoryRows()` | Every category as the categories page lists it. | the caller authorizes |
| `setCategoryArchived(id, archived)`, `reorderCategories(ids)` | Archives a category or puts it back in use. Orders the categories. | the caller authorizes |
| `findCategory(id)`, `findCategoryBySlug(slug)` | One category, or a `NotFoundError`. | the caller authorizes |
| `recordThread({ categoryId, authorUserId, title, body })` | Starts a thread. The author follows it. | the caller authorizes |
| `recordReply({ threadId, parentReplyId?, authorUserId, body })` | Adds a reply, sets the thread's `lastActivityAt` and calls `onReplied`. The author follows the thread. It adds the reply to a locked thread too: `postReply` refuses one. | the caller authorizes |
| `updateThread(id, { title, body }, byUserId)`, `updateReply(id, body, byUserId)` | Changes the text and sets `editedAt`. | the caller authorizes |
| `moveThread(id, categoryId)`, `setPinned(id, pinned)`, `setLocked(id, locked)` | Moves, pins or locks a thread. | the caller authorizes |
| `removeThread(id, byUserId, reason?)`, `restoreThread(id)`, `removeReply(id, byUserId, reason?)`, `restoreReply(id)` | Removes a post and puts it back. | the caller authorizes |
| `listThreads(filter?)`, `countThreads(filter?)` | Pinned threads first, then latest activity. The filter is `{ categoryId?, includeRemoved?, page?, pageSize? }`, and `page` starts at 1. | the caller authorizes |
| `findThread(id)`, `findReply(id)`, `listReplies(threadId)` | Rows by id. | the caller authorizes |
| `follow(threadId, userId)`, `unfollow(threadId, userId)`, `isFollowing(threadId, userId)`, `followers(threadId)` | Who follows a thread. | the caller authorizes |
| `toggleReaction(threadId, replyId, userId, kind)`, `reactionCounts(threadId, viewerUserId)` | Reactions. | the caller authorizes |
| `searchThreads(words, page?, pageSize?)` | Postgres full-text search over titles, bodies and replies, in the `english` configuration. | the caller authorizes |
| `replyNotificationData(reply, thread, { replyUrl, threadUrl })` | The data of the reply notification email. | the caller authorizes |
| `sample({ authors, threads?, months?, today? })` | Sample data, counted as `{ categories, threads, replies, reactions }`. The first of `authors` writes for the team. Left out, `threads` is 40 (at most 46), `months` is 6 and `today` is the server's day, as `"2026-12-24"`. It adds categories to a forum with none, calls `onThreadCreated` and `onReplied` for each post, adds nothing on a second call, and throws a `ForbiddenError` on a deploy machine. | the caller authorizes |
| `replyFragment(replyId)` | `#reply-` and the reply's id. | reads no data |
| `pageQuery(page, words?)` | `?page=2` or `?q=logs&page=2`. | reads no data |

The pages call these `@rpc` functions, which act as the current person.

| Function | Action | Access |
|---|---|---|
| `createThread({ categoryId, title, body })` returns the thread's id | `Post` | checks access itself |
| `postReply({ threadId, parentReplyId, body })` | `Post`. A locked thread takes replies only with `Moderate`. | checks access itself |
| `editThread(threadId, { title, body })`, `editReply(replyId, body)`, `removePost(threadId, replyId, reason)` | `Post` for the person's own post, or `Moderate` | checks access itself |
| `react(threadId, replyId, kind)`, `followThread(threadId, following)` | `Post` | checks access itself |
| `restorePost(threadId, replyId)`, `pinThread(threadId, pinned)`, `lockThread(threadId, locked)` | `Moderate` | checks access itself |
| `saveCategory(input)` with the input of `recordCategory`, `removeCategory(categoryId)`, `refreshCategories()`, `archiveCategory(categoryId, archived)`, `moveCategory(categoryId, by)` | `Moderate` | checks access itself |
| `refreshThread(threadId)` | `Read` | checks access itself |

## Hooks

Each hook may return a promise, and the package awaits it.

| Hook | Type | Meaning |
|---|---|---|
| `authorize` | `(action: CommunityDiscussAction, about: DiscussRequest) => boolean \| Promise<boolean>` | Only `true` allows the action. The hook may throw an `AuthError` so the app sends a visitor to sign in. A `ForbiddenError` with a message refuses a post, and the page shows the message under the reply box. |
| `currentUserId` | `() => string \| null \| Promise<string \| null>` | The id of the current person, a UUID, or null for a visitor. A visitor never posts, even when `authorize` returns `true` for `Post`. |
| `user` | `(userId: string) => DiscussUser \| null \| undefined \| Promise<DiscussUser \| null \| undefined>` | How a person is shown: `{ name, avatarUrl?, badge? }`. An id the hook does not know is shown as "Member". |
| `onThreadCreated` | `(thread: Thread) => unknown` | Called inside the transaction that writes the thread. A throw undoes the thread. |
| `onReplied` | `(reply: Reply, thread: Thread, followerUserIds: string[]) => unknown` | Called inside the transaction that writes the reply. `followerUserIds` leaves out the author of the reply. |
| `references` | `(text: string) => Reference[] \| Promise<Reference[]>` | Given the Markdown of one post, returns `{ token, url, title, state?, variant? }` for each token it knows, such as `#12`. The thread page links each token. It calls the hook on each load. |
| `onReferenced` | `(reference: Reference, from: ReferenceSource) => unknown` | Called once for each reference, inside the transaction of the write that adds it. `from` is `{ threadId, replyId, title, byUserId }`, and `replyId` is null for the thread's own body. |

`about` is `{ userId, operation, categoryId?, threadId?, replyId?, title?,
body? }`. For `Read` the package asks the hook about each category by its
`categoryId`: the discussions page, the category page and the search page
hold only the categories the hook allows and the threads of those
categories, and the thread page and each `@rpc` function that returns a
thread ask about the thread's `categoryId` before they read or write. A
removed thread takes no reply, edit, reaction or follower, and a removed
reply no edit, reaction or answer. A `Thread` and a `Reply` have `createdAt` and the columns of their
table under Tables, without `searchVector`.

`onReplied` sends the reply notification with `email()` of `@elements/app`
and the app's own `@email` template, which holds `<ReplyNotificationBody>`.
`email()` sends when it is called, before the reply is committed. An app
that must send after the commit schedules a job in the hook.

```ehtml app/emails/reply-notification/index.ehtml
import type { ReplyNotificationData } from "@elements/community-discuss/models";
import { ReplyNotificationBody } from "@elements/community-discuss/emails/reply-notification/template";

/** @email */
<html lang="en" (data: ReplyNotificationData)>
  <body>
    <ReplyNotificationBody {data} />
  </body>
</html>
```

```ts setup/packages.ts
import { email, getAppUrl } from "@elements/app";
import { replyFragment } from "@elements/community-discuss/models";
import ReplyEmail from "#app/emails/reply-notification";

communityDiscuss.configure({}, {
  onReplied: (reply, thread, followerUserIds) => {
    const threadUrl = `${getAppUrl()}/community/threads/${thread.id}`;

    const data = communityDiscuss.replyNotificationData(reply, thread, {
      replyUrl: `${threadUrl}${replyFragment(reply.id)}`,
      threadUrl,
    });

    for (const userId of followerUserIds) {
      const user = auth.findUser(userId);

      if (user) {
        email({ to: user.email, subject: data.subject, body: new ReplyEmail({ data }) });
      }
    }
  },
});
```

## Pages

Each import path starts with `@elements/community-discuss/pages/`. The
folder exports `load` (default), the data type and the links type, and
`/template` exports the tag. A links member under "Accepts `null`" is not
drawn when it is `null`.

| Folder | Tag | Data type | Reads | Required links | Accepts `null` |
|---|---|---|---|---|---|
| `discussions` | `<Discussions>` | `DiscussionsData` | `query.page` | `discussions`, `thread`, `newThread` | `category`, `search`, `categories`, `signIn` |
| `category` | `<Category>` | `CategoryData` | `params.slug`, `query.page` | `discussions`, `category`, `thread`, `newThread` | `search`, `signIn` |
| `thread` | `<Thread>` | `ThreadData` | `params.id`, a UUID | `discussions` | `category`, `signIn` |
| `new-thread` | `<NewThread>` | `NewThreadData` | `query.category`, a slug | `discussions`, `thread` | |
| `search` | `<Search>` | `SearchData` | `query.q`, `query.page` | `discussions`, `thread` | `category` |
| `categories` | `<Categories>` | `CategoriesData` | nothing | `discussions` | `category` |

`thread` is `(id: string) => string`, `category` is
`(slug: string) => string`, and every other link is a `string`. The links
type is the data type's name with `Links` in place of `Data`.

`load` of `new-thread` throws an `AuthError` for a visitor. The app's
category page ends its `newThread` link with `?category=` and `data.slug`,
and the new thread page opens with that category chosen. Every open page of
a thread reads the posts again when anybody replies, edits, reacts or
moderates.

## Configuration

`configure(opts?: DiscussOptions, hooks?: DiscussHooks): void`

| Option | Type | Default | Meaning |
|---|---|---|---|
| `pageSize` | `number` | `25` | How many threads a page of a list shows. |

The app's section is `communityDiscuss: { pageSize: 25 }`, passed as
`config.communityDiscuss`.

## Permissions

| `CommunityDiscussAction` | Asked for by |
|---|---|
| `Read` | The `discussions`, `category`, `thread` and `search` pages, and `refreshThread`. |
| `Post` | The `new-thread` page and the `@rpc` functions marked `Post` under Exports. |
| `Moderate` | The `categories` page, the `@rpc` functions marked `Moderate`, and editing or removing another person's post. |

A removed post keeps its row. A removed reply shows "This reply was
removed.", and its text is sent to no browser. A removed thread is left out
of the lists and the search, and only its author and moderators can open its
page.

## Tables

Schema `communityDiscuss`. Every table has `createdAt` and `updatedAt`. A
column that ends in `UserId` is the id of one of the app's users, a `uuid`
with no foreign key.

| Table | Columns |
|---|---|
| `categories` | `id`, `name`, `slug`, `description`, `position`, `archivedAt` |
| `threads` | `id`, `categoryId`, `authorUserId`, `title`, `body`, `pinned`, `locked`, `editedAt`, `removedAt`, `removedByUserId`, `removedReason`, `lastActivityAt`, `searchVector` |
| `replies` | `id`, `threadId`, `parentReplyId`, `authorUserId`, `body`, `editedAt`, `removedAt`, `removedByUserId`, `removedReason`, `searchVector` |
| `reactions` | `id`, `threadId`, `replyId`, `userId`, `kind` |
| `subscriptions` | `threadId`, `userId`. One person following a thread. |
| `referenceNotices` | `id`, `threadId`, `replyId`, `token`. A reference `onReferenced` was called for. |

`lastActivityAt` is the instant of the thread's latest reply. An archived
category keeps its threads and its page and takes no new thread. A reply
answers only a top-level reply of the same thread, and a person leaves each
reaction once on a post.

## Values

| Column | TypeScript enum | Values |
|---|---|---|
| `reactions.kind` | `ReactionKind` | `thumbsUp`, `thumbsDown`, `laugh`, `hooray`, `confused`, `heart`, `rocket`, `eyes` |
