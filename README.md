# @elements/community-discuss

A discussion board for an app: categories, threads, replies one level deep,
reactions, following a thread, moderation and search. It adds six pages the
app renders in its own layout, and the body of one email. It has no users table. The app says who the
current person is and how a person is shown, through hooks.

A thread's body and a reply are Markdown. They are stored as the text the
person wrote and rendered by the Markdown renderer of `@elements/ui`, which
lets HTML through only from a list of safe tags and attributes, so a post
cannot run script in the page of the person who reads it.

## Integration

Each example below is a file of the SaaS scaffold. Names that start with
`#app/` are that scaffold's own files. The package holds no path and no URL:
the app's `index.ts` routes each page, and each of the app's pages passes the
package's template the links that template shows.

### Install

```bash Terminal
elements install @elements/community-discuss
```

The build applies the package's one migration, which creates the
`communityDiscuss` schema.

### Config Keys

```jsoc config.jsoc
communityDiscuss: {
  pageSize: 25,
},
```

`pageSize` is how many threads a page of a list shows, and it is the
package's one key. Its default is 25, so an app that wants 25 can leave the
section out and call `configure` with hooks alone. The value is the same in
development and in production, and it is not a secret.

### Setup

```ts setup/packages.ts
import config from "#config";
import { getAppUrl } from "@elements/app";
import * as auth from "@elements/auth";
import * as communityDiscuss from "@elements/community-discuss";
import { replyFragment } from "@elements/community-discuss/models";
import { SendReplyNotificationJob } from "#app/jobs/send-reply-notification";
import { issueReferences, noteIssueMention } from "#app/shared/community";
import { authorizeCommunityDiscuss } from "#app/shared/guard";
import { mailIsOn } from "#app/shared/mail";
import { personOf } from "#app/shared/users";

/* The id of the signed-in user, or null for nobody. Several packages ask. */
function currentUserId(): string | null {
  return auth.currentUser()?.id ?? null;
}

// The discussions. A post that says #12 shows issue 12 of the support
// tracker, and the issue's timeline says which thread mentioned it. A reply
// schedules one email for each person who follows the thread, inside the
// reply's transaction. The email's two links are built here, from the app's
// URL and the route index.ts gives the thread page.
//
// onThreadCreated is not passed: nobody is told about a new thread.
communityDiscuss.configure(config.communityDiscuss, {
  authorize: authorizeCommunityDiscuss,
  currentUserId,
  user: personOf,
  references: issueReferences,
  onReferenced: noteIssueMention,
  onReplied: (reply, thread, followerUserIds) => {
    if (!mailIsOn()) {
      return;
    }

    const threadUrl = `${getAppUrl()}/community/threads/${thread.id}`;

    const data = communityDiscuss.replyNotificationData(reply, thread, {
      replyUrl: `${threadUrl}${replyFragment(reply.id)}`,
      threadUrl,
    });

    for (const userId of followerUserIds) {
      new SendReplyNotificationJob({ userId, replyId: reply.id, data }).schedule();
    }
  },
});
```

`mailIsOn` is the app's own switch. It returns `false` only while the app
writes its demo data, so the demo's replies send no email. `getAppUrl()` is
the app's public address from `@elements/app`, and `replyFragment(reply.id)`
is `#reply-` and the reply's id, the place of the reply on the thread's page.

The `authorize` hook returns `true` to allow an action. The SaaS scaffold keeps
one row for each action. Anyone reads, a signed-in person posts, and the
people with the `employee` role moderate:

```ts app/shared/guard.ts
import { CommunityDiscussAction } from "@elements/community-discuss/models";
import * as auth from "@elements/auth";
import { hasEveryRole } from "@elements/auth/models";
import { EMPLOYEE } from "./access";

const ANYONE = "anyone";
const SIGNED_IN = "signed in";

type Who = typeof ANYONE | typeof SIGNED_IN | string[];

const COMMUNITY_DISCUSS: Record<CommunityDiscussAction, Who> = {
  [CommunityDiscussAction.Read]: ANYONE,
  [CommunityDiscussAction.Post]: SIGNED_IN,
  [CommunityDiscussAction.Moderate]: EMPLOYEE,
};

/* True when the current session is one of the people an action is open to. */
function isOpenTo(who: Who): boolean {
  if (who === ANYONE) {
    return true;
  }

  const user = auth.currentUser();

  if (!user) {
    return false;
  }

  return who === SIGNED_IN || hasEveryRole(user.roles, who);
}

/** @server */
export function authorizeCommunityDiscuss(action: CommunityDiscussAction): boolean {
  return isOpenTo(COMMUNITY_DISCUSS[action]);
}
```

`EMPLOYEE` is `["employee"]`, exported from the app's `app/shared/access.ts`.

The `user` hook returns how a person is shown. `isStaff` is the app's own
function that is true for a user with the `employee` role:

```ts app/shared/users.ts
import * as auth from "@elements/auth";
import { isStaff } from "./routes";

export interface Person {
  name: string;
  badge: string | null;
}

/** @server */
export function personOf(userId: string): Person | null {
  const user = auth.findUser(userId);

  if (!user) {
    return null;
  }

  return {
    name: user.name || user.email.split("@")[0],
    badge: isStaff(user.roles) ? "Staff" : null,
  };
}
```

### Routes

The SaaS scaffold routes the pages at `/community` on its customer site. The
fixed paths are routed before the two that take a parameter. The categories
page is for moderators, so the app routes it in its staff application:

```ts index.ts
import discussions from "#app/pages/community/discussions";
import discussCategory from "#app/pages/community/category";
import discussThread from "#app/pages/community/thread";
import newThread from "#app/pages/community/new-thread";
import discussSearch from "#app/pages/community/search";
import staffCategories from "#app/pages/staff/categories";

app.route("/community", discussions);
app.route("/community/new", newThread);
app.route("/community/search", discussSearch);
app.route("/community/c/:slug", discussCategory);
app.route("/community/threads/:id", discussThread);
app.route("/b/support/categories", staffCategories);
```

Each route is a wrapper page of two files. The wrapper calls the package's
`load` and puts the package's template in the app's layout. The template
takes `links`: the address of each page the package's page links to, written
here with the same paths `index.ts` routes. A link that needs an id or a
slug is a function. `links` has no default, so a wrapper that leaves a link
out is a compile error:

```ts app/pages/community/thread/index.ts
import { Request, Response } from "@elements/app";
import load from "@elements/community-discuss/pages/thread";
import { currentViewer } from "#app/shared/viewer";
import html from "./template";

export default function route(req: Request, res: Response) {
  return new html({
    viewer: currentViewer(),
    data: load(req, res),
  });
}
```

```ehtml app/pages/community/thread/template.ehtml
import "./style.css";
import favicon from "#app/shared/assets/favicons/favicon.svg";
import type { ThreadData } from "@elements/community-discuss/pages/thread";
import { Thread } from "@elements/community-discuss/pages/thread/template";
import { PublicLayout } from "#app/shared/templates/public-layout";
import { NOBODY, Viewer } from "#app/shared/viewer";

<html lang="en" class="page-community-thread" (
  viewer: Viewer = NOBODY,
  data: ThreadData,
)>
  <head>
    <title>{`${data.title} | SaaS`}</title>
    <meta name="description" content="One thread of the discussions and its replies.">
    <link rel="icon" type="image/svg+xml" href={favicon} />
  </head>
  <body>
    <PublicLayout active="community" {viewer}>
      <div class="page-shell community-page">
        <Thread
          {data}
          links={{
            discussions: "/community",
            category: (slug) => `/community/c/${slug}`,
            signIn: `/account/sign-in?next=/community/threads/${data.thread.id}`,
          }}
        />
      </div>
    </PublicLayout>
  </body>
</html>
```

`PublicLayout`, `Viewer`, `NOBODY` and `currentViewer` are the app's own:
the header of its customer site and who is signed in. The other wrappers
have the same two files with the folder, tag, data type and links type of
their row in the Pages table. This is the package's template in the wrapper
of the discussions page, with every link that page shows:

```ehtml app/pages/community/discussions/template.ehtml
<Discussions
  {data}
  links={{
    discussions: "/community",
    category: (slug) => `/community/c/${slug}`,
    thread: (id) => `/community/threads/${id}`,
    search: "/community/search",
    newThread: "/community/new",
    categories: "/b/support/categories",
    signIn: "/account/sign-in?next=/community",
  }}
/>
```

The wrapper of a category's page ends its `newThread` link with the
category's slug, and the new thread page then opens with that category
chosen: ``newThread: `/community/new?category=${data.slug}` ``. The staff
wrapper of the categories page sets the title the sidebar uses:

```ts app/pages/staff/categories/index.ts
import { Request, Response } from "@elements/app";
import load from "@elements/community-discuss/pages/categories";
import { shellFor } from "#app/shared/shell";
import html from "./template";

export default function route(req: Request, res: Response) {
  return new html({
    shell: shellFor(req),

    // The page's title and heading are the name the sidebar gives the page.
    data: { ...load(req, res), title: "Discussion Categories" },
  });
}
```

### Menu

The header of the SaaS scaffold's public layout links to the discussions as
"Community", at `/community`. The discussions page links to the new thread
page, the search and each category, at the addresses its wrapper passes in
`links`. The staff sidebar is the `AREAS` list of
the app's `app/shared/templates/site-layout/index.ehtml`, and the categories
page is one entry of its Support area:

```ts app/shared/templates/site-layout/index.ehtml
{ page: "support-categories", label: "Discussion Categories", href: "/b/support/categories", icon: "folder" },
```

### Hooks

**`@elements/auth`, through `authorize`, `currentUserId` and `user`.** The
three functions are under Setup above.

**`@elements/community-issues`, through `references` and `onReferenced`.**
A post that says `#12` shows issue 12 as a link with the issue's title and
status, and the issue's timeline says which thread mentioned it. Neither
package imports the other:

```ts app/shared/community.ts
import * as auth from "@elements/auth";
import type { Reference, ReferenceSource } from "@elements/community-discuss/models";
import { replyFragment } from "@elements/community-discuss/models";
import * as communityIssues from "@elements/community-issues";
import type { Viewer } from "@elements/community-issues/models";
import { isStaff } from "./routes";

/** @server */
export function issuesViewer(): Viewer {
  const user = auth.currentUser();

  return { userId: user?.id ?? null, staff: user ? isStaff(user.roles) : false };
}

/** @server */
export function issueReferences(text: string): Reference[] {
  const found: Reference[] = [];

  for (const match of text.matchAll(/#(\d+)/g)) {
    const reference = communityIssues.referenceFor(Number(match[1]), issuesViewer());

    if (reference !== null) {
      found.push(reference);
    }
  }

  return found;
}

/** @server */
export function noteIssueMention(reference: Reference, from: ReferenceSource): void {
  const reply = from.replyId === null ? "" : replyFragment(from.replyId);

  communityIssues.noteMention(Number(reference.token.slice(1)), {
    title: from.title,
    url: `/community/threads/${from.threadId}${reply}`,
    byUserId: from.byUserId,
  });
}
```

`from` names the post by its thread's id and its reply's id, and the app
writes the address of that post with the route `index.ts` gives the thread
page. `referenceFor` returns `null` for a private issue the person cannot read,
so the title of that issue is never shown in a thread. The loop is a `for`,
not a `map`, because `referenceFor` reads the database and the build waits
for a call in a loop.

**`@elements/email`, through `onReplied`.** The hook runs inside the
transaction that adds the reply, so it schedules a job, and the job sends
after the reply is committed. The package writes the email's body and the
app wraps the body in an `@email` template of its own:

```ts app/jobs/send-reply-notification.ts
import { Job } from "@elements/app";
import * as email from "@elements/email";
import type { ReplyNotificationData } from "@elements/community-discuss/models";
import ReplyNotificationEmail from "#app/emails/reply-notification";
import { sendOnce } from "#app/shared/mail";
import { emailOf } from "#app/shared/users";

export interface SendReplyNotificationJobFields {
  /** The person who follows the thread. */
  userId: string;

  /** The id of the reply, which with the user makes the email's key. */
  replyId: string;
  data: ReplyNotificationData;
}

export class SendReplyNotificationJob extends Job<SendReplyNotificationJobFields> {
  run() {
    const { userId, replyId, data } = this.fields;

    sendOnce({
      to: emailOf(userId),
      subject: data.subject,
      body: new ReplyNotificationEmail({ layout: email.layoutData(), data }),
      userId,
      key: `reply:${replyId}:${userId}`,
    });
  }
}
```

`emailOf` is the app's function that returns a user's email address.
`sendOnce` is the app's function that calls `email.send` of
`@elements/email` with `key` as the idempotency key, so a job that runs
twice sends one email.

```ehtml app/emails/reply-notification/index.ehtml
import "./style.css";
import type { LayoutData } from "@elements/email/models";
import { Layout } from "@elements/email/emails/layout/template";
import type { ReplyNotificationData } from "@elements/community-discuss/models";
import { ReplyNotificationBody } from "@elements/community-discuss/emails/reply-notification/template";

/** @email */
<html lang="en" (
  layout: LayoutData,
  data: ReplyNotificationData,
)>
  <head>
    <title>{data.subject}</title>
  </head>
  <body class="email reply-notification">
    <Layout data={layout}>
      <ReplyNotificationBody {data} />
    </Layout>
  </body>
</html>
```

## Tables

| Table | One row is | Columns |
|---|---|---|
| `communityDiscuss.categories` | a group of threads | `id`, `createdAt`, `updatedAt`, `name`, `slug`, `description`, `position`, `archivedAt` |
| `communityDiscuss.threads` | one discussion | `id`, `createdAt`, `updatedAt`, `categoryId`, `authorUserId`, `title`, `body`, `pinned`, `locked`, `editedAt`, `removedAt`, `removedByUserId`, `removedReason`, `lastActivityAt`, `searchVector` |
| `communityDiscuss.replies` | an answer to a thread or to a top-level reply | `id`, `createdAt`, `updatedAt`, `threadId`, `parentReplyId`, `authorUserId`, `body`, `editedAt`, `removedAt`, `removedByUserId`, `removedReason`, `searchVector` |
| `communityDiscuss.reactions` | one person's reaction to a thread or a reply | `id`, `createdAt`, `updatedAt`, `threadId`, `replyId`, `userId`, `kind` |
| `communityDiscuss.subscriptions` | one person following a thread | `threadId`, `userId`, `createdAt`, `updatedAt` |
| `communityDiscuss.referenceNotices` | a reference the app was told about | `id`, `createdAt`, `updatedAt`, `threadId`, `replyId`, `token` |

A column that ends in `UserId` holds the id of one of the app's users. It is a
plain `uuid` with no foreign key, because the users are the app's.

`threads.lastActivityAt` is the instant of the thread's latest reply. It is
stored, although the replies give it, because every list sorts by it. The
function that adds a reply sets it in the reply's transaction. Reply counts and
the last person to reply are computed by the query that lists the threads.
`searchVector` is a column the database generates from the title and body.
A trigger sets a row's `updatedAt` on every update. `categories.archivedAt` is
set when a moderator archives a category: the category keeps its threads and
its page, takes no new thread, and is left out of the tabs and of the new
thread page.

The database holds these rules itself: a reply and the reply it answers are in
one thread, a reply answers only a top-level reply, a removal has its instant
and its person together, a person leaves each reaction once on a post, and a
category with threads cannot be deleted.

## Enums

| TypeScript | Postgres type | Values |
|---|---|---|
| `ReactionKind` | `communityDiscuss.reactionKind` | `thumbsUp`, `thumbsDown`, `laugh`, `hooray`, `confused`, `heart`, `rocket`, `eyes` |
| `CommunityDiscussAction` | none, it is passed to `authorize` | `Read`, `Post`, `Moderate` |

## Configuration

`configure(opts?: DiscussOptions, hooks?: DiscussHooks): void` is called in
the app's `setup/packages.ts`. "Integration" above shows the call.

```ts
interface DiscussOptions {
  pageSize?: number;    // threads on a page of a list, 25 by default
}
```

No option is a path or a URL. The app's `index.ts` routes the pages, each
wrapper page passes its links, and the app builds the URLs of an email.

## Hooks

Every hook may return a promise, and the package waits for it.

```ts
interface DiscussHooks {
  authorize?: (action: CommunityDiscussAction, about: DiscussRequest) => boolean | Promise<boolean>;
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
  reads only because the app's hook returns `true` for `CommunityDiscussAction.Read`
  when `about.userId` is null. The hook may throw an `AuthError` so the app
  sends a visitor to sign in.
- `currentUserId` returns null for a visitor who is not signed in. A visitor
  never posts, even when `authorize` returns `true` for `Post`.
- `user` is the only thing the package knows about a person. An id the hook
  does not know is shown as "Member".
- `onThreadCreated` and `onReplied` are called inside the transaction that
  writes the row. A throw rolls the row back. `followerUserIds` is the people
  who follow the thread, without the author of the reply.
- `references` and `onReferenced` are in "References" below.

## Permissions

| Action | Functions that ask for it |
|---|---|
| `CommunityDiscussAction.Read` | the `discussions`, `category`, `thread` and `search` pages, `refreshThread` |
| `CommunityDiscussAction.Post` | the `new-thread` page, `createThread`, `postReply`, `editThread`, `editReply`, `removePost`, `react`, `followThread` |
| `CommunityDiscussAction.Moderate` | the `categories` page, `pinThread`, `lockThread`, `restorePost`, `saveCategory`, `removeCategory`, `refreshCategories`, `archiveCategory`, `moveCategory`, and editing or removing another person's post |

## Rate Limits

The package has no rate limit and no spam filter. Both belong in the app's
`authorize` hook, which is given the person, the operation, and the title and
body being posted, before anything is written. A hook that counts a
person's posts of the last minute throws a `ForbiddenError` with a message
of its own, such as "You are posting too fast. Try again in a minute.", and
the page shows that message under the reply box.

## Exports

`@elements/community-discuss` exports `configure`, the types and enums of
`./models`, and these functions. The functions in the first table check no
access and take the acting person as an argument. An app calls them from a
seed, a job or an API route.

| Function | What it does |
|---|---|
| `recordCategory(input)` | Adds a category, or with an id changes it. |
| `deleteCategory(id)` | Deletes a category that has no threads. |
| `listCategories(includeArchived?)` | The categories in use, each with its thread count and latest activity. With `true`, archived ones too. |
| `categoryRows()` | Every category as the categories page lists it. |
| `setCategoryArchived(id, archived)` | Archives a category, or puts it back in use. |
| `reorderCategories(ids)` | Lists the categories in the order of the ids. |
| `replyNotificationData(reply, thread, { replyUrl, threadUrl })` | The data of the reply notification email, with the two URLs the app built. |
| `replyFragment(replyId)` | `#reply-` and the reply's id: the place of a reply on the thread's page, which an app adds to its thread page's address. |
| `pageQuery(page, words?)` | The link to a page of a list as a query, `?page=2` or `?q=logs&page=2`. |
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

These are the `@rpc` functions the pages call. Each asks `authorize` first and
acts as the current person.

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
| `refreshCategories()`, `archiveCategory(categoryId, archived)`, `moveCategory(categoryId, by)` each return every category | `Moderate` |
| `refreshThread(threadId)` | `Read` |

A seed adds the first categories with `recordCategory`. After that a
moderator manages them on the `categories` page.

## Pages

Each page is a `load(req, res)` function and a template with two attributes:
`data`, which `load` returns, and `links`, which the app's wrapper page
writes. The app writes the route and the `<html>` page around them. The
Route column is where the SaaS scaffold routes each page. An app may route
a page at any path, with `:slug` for the category page and `:id` for the
thread page.

| Folder | Tag | Data type | Links type | Route | Reads |
|---|---|---|---|---|---|
| `discussions` | `<Discussions>` | `DiscussionsData` | `DiscussionsLinks` | `/community` | `query.page` |
| `category` | `<Category>` | `CategoryData` | `CategoryLinks` | `/community/c/:slug` | `params.slug`, `query.page` |
| `thread` | `<Thread>` | `ThreadData` | `ThreadLinks` | `/community/threads/:id` | `params.id` |
| `new-thread` | `<NewThread>` | `NewThreadData` | `NewThreadLinks` | `/community/new` | `query.category` |
| `search` | `<Search>` | `SearchData` | `SearchLinks` | `/community/search` | `query.q`, `query.page` |
| `categories` | `<Categories>` | `CategoriesData` | `CategoriesLinks` | `/b/support/categories` | nothing |

A page's folder exports its links type and its data type:
`import type { ThreadData, ThreadLinks } from "@elements/community-discuss/pages/thread"`.

```ts
interface DiscussionsLinks {
  discussions: string;                   // the discussions page, for the tab of all threads
  category: (slug: string) => string;    // the page of one category
  thread: (id: string) => string;        // the page of one thread
  search: string;                        // the search page, which gets the words as ?q=
  newThread: string;                     // the new thread page
  categories: string;                    // the categories page, shown to a moderator
  signIn: string;                        // the app's sign-in page, shown to a visitor
}

interface CategoryLinks {
  discussions: string;
  category: (slug: string) => string;
  thread: (id: string) => string;
  search: string;
  newThread: string;                     // an app ends it with ?category= and data.slug
  signIn: string;
}

interface ThreadLinks {
  discussions: string;
  category: (slug: string) => string;
  signIn: string;
}

interface NewThreadLinks {
  discussions: string;                   // the link back and Cancel
  thread: (id: string) => string;        // where the page goes after Post thread
}

interface SearchLinks {
  discussions: string;
  thread: (id: string) => string;
  category: (slug: string) => string;
}

interface CategoriesLinks {
  discussions: string;
  category: (slug: string) => string;
}
```

The routes, the menu entries and two wrapper pages are under "Integration".

Each list reads one page of threads from the database, `pageSize` threads,
and the page number is in the URL as `?page=2`. The search page keeps the
words in the URL as `?q=`. A link to another page of a list is that query
alone, which the browser adds to the address it is on, and the search box of
the search page has no action for the same reason. The lists order by
pinned, latest activity and id, and the search by rank, latest activity and
id, so no two threads share a place.

Post thread calls `createThread`, which returns the new thread's id, and the
page then opens `links.thread(id)`. The new thread page's `load` throws an
`AuthError` for a visitor who is not signed in, and the app answers that
error as it does for every signed-out request.

The `categories` page is for moderators: `load` asks for
`CommunityDiscussAction.Moderate`. It lists every category, archived ones
included, and a moderator adds a category, renames one, moves one up or down
the list and archives or restores one. A renamed category keeps its slug, so
links to it keep working. The discussions page shows a moderator a
Categories button that links to `links.categories`.

The discussions, category, search, new thread and categories pages use
`PageHeader` from `@elements/ui` for the title, the description, the link back
and the buttons. The categories page uses `TableFrame` and `FormSection`, and
the new thread page uses `FormSection` and `FormFooter`. The lists of threads
and the thread page keep the package's own rows and cards in an 820px column.

The thread page listens on a channel for its own thread. When anybody replies,
edits, reacts or moderates, every open page of that thread reads the posts
again, so a reply appears without a reload.

A visitor who is not signed in sees every page that `authorize` allows `Read`
for. The reply box is replaced by a link to `links.signIn`.

## Emails

The package sends no email and builds no HTML for one. It exports the body of
one email as a template, and a function that returns the template's data. The
app writes the email template around the body and sends it.

| Template | Import | Data function | For |
|---|---|---|---|
| `<ReplyNotificationBody>` | `@elements/community-discuss/emails/reply-notification/template` | `replyNotificationData(reply, thread, urls)` | a person who follows a thread, when somebody replies to it |

```ts
interface ReplyNotificationData {
  subject: string;      // "New reply in" and the thread's title
  threadTitle: string;
  authorName: string;   // from the user hook
  excerpt: string;      // the start of the reply, at most 600 characters
  replyUrl: string;     // urls.replyUrl, as the app passed it
  threadUrl: string;    // urls.threadUrl, as the app passed it
}

interface ReplyNotificationUrls {
  replyUrl: string;     // the thread page's URL and replyFragment(reply.id)
  threadUrl: string;    // the thread page's URL, where the person stops following
}
```

The app builds both URLs from `getAppUrl()` of `@elements/app` and the route
its `index.ts` gives the thread page, and passes them as the third argument.

The `onReplied` hook is called inside the transaction that adds the reply, so
the app schedules a job there and the job sends the email after the
transaction commits. "Integration" shows the hook, the job and the app's
`@email` template around the body.

## Search

`searchThreads` uses Postgres full-text search with the `english`
configuration. The words are read as a search engine reads them: quotes find a
phrase and a minus leaves a word out. A match in a title ranks above a match
in a body, and a thread is returned once with the words around its strongest
match. Removed threads and removed replies are not searched.

## Moderation

A person with `CommunityDiscussAction.Moderate` can:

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

## References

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
transaction that writes the post. `from` is `{ threadId, replyId, title,
byUserId }`, and `replyId` is null when the thread's own body holds the
reference. The app writes the address of the post from the two ids.

These two hooks connect the board to `@elements/community-issues`. The
`references` hook asks the issues package about each `#number` in the text,
for the person who is looking, and `onReferenced` adds a "mentioned in" event
to the issue's timeline. "Integration" shows both hooks.
