/** What a person can do in the discussions. The app's authorize hook is given one. */
export enum CommunityDiscussAction {
  /** Open the discussions, category, thread and search pages. */
  Read,

  /** Start a thread, reply, edit and remove one's own posts, react and follow a thread. */
  Post,

  /** Pin and lock a thread, edit, remove and restore anybody's post, and manage categories. */
  Moderate,
}

/**
 * What the app's authorize hook is told about the action, so it can refuse
 * by person, by category, by thread or by the size of what is being posted.
 * A rate limit or a spam check belongs in the hook.
 */
export interface DiscussRequest {
  /** The current user's id from the app's `currentUserId` hook, or null when nobody is signed in. */
  userId: string | null;

  /** The function that asked, such as "createThread" or "thread page". */
  operation: string;
  categoryId?: string;
  threadId?: string;
  replyId?: string;

  /** The title and body being posted, for a spam check. */
  title?: string;
  body?: string;
}

/**
 * A reaction to a thread or a reply. The values are the ones the check
 * constraint reactionsKindCheck allows in communityDiscuss.reactions.kind,
 * and a test compares the two lists.
 */
export enum ReactionKind {
  ThumbsUp = "thumbsUp",
  ThumbsDown = "thumbsDown",
  Laugh = "laugh",
  Hooray = "hooray",
  Confused = "confused",
  Heart = "heart",
  Rocket = "rocket",
  Eyes = "eyes",
}

/** Every reaction, in the order the picker shows them. */
export const REACTION_KINDS: ReactionKind[] = [
  ReactionKind.ThumbsUp,
  ReactionKind.ThumbsDown,
  ReactionKind.Laugh,
  ReactionKind.Hooray,
  ReactionKind.Confused,
  ReactionKind.Heart,
  ReactionKind.Rocket,
  ReactionKind.Eyes,
];

const REACTION_EMOJI: Record<ReactionKind, string> = {
  [ReactionKind.ThumbsUp]: "\u{1F44D}",
  [ReactionKind.ThumbsDown]: "\u{1F44E}",
  [ReactionKind.Laugh]: "\u{1F604}",
  [ReactionKind.Hooray]: "\u{1F389}",
  [ReactionKind.Confused]: "\u{1F615}",
  [ReactionKind.Heart]: "\u{2764}\u{FE0F}",
  [ReactionKind.Rocket]: "\u{1F680}",
  [ReactionKind.Eyes]: "\u{1F440}",
};

const REACTION_NAMES: Record<ReactionKind, string> = {
  [ReactionKind.ThumbsUp]: "Thumbs up",
  [ReactionKind.ThumbsDown]: "Thumbs down",
  [ReactionKind.Laugh]: "Laugh",
  [ReactionKind.Hooray]: "Hooray",
  [ReactionKind.Confused]: "Confused",
  [ReactionKind.Heart]: "Heart",
  [ReactionKind.Rocket]: "Rocket",
  [ReactionKind.Eyes]: "Eyes",
};

/** The emoji a reaction is shown as. */
export function reactionEmoji(kind: ReactionKind): string {
  return REACTION_EMOJI[kind];
}

/** The name of a reaction, for a screen reader and a tooltip. */
export function reactionName(kind: ReactionKind): string {
  return REACTION_NAMES[kind];
}

/** A group of threads. slug is the category's name in a URL. */
export interface Category {
  id: string;
  createdAt: Date;
  name: string;
  slug: string;
  description: string | null;
  position: number;

  /** When a moderator archived it, or null for a category in use. */
  archivedAt: Date | null;
}

/** A category to add, or with an id, the changes to a category. */
export interface NewCategory {
  id?: string;
  name: string;

  /** Left out, the slug is made from the name. */
  slug?: string;
  description?: string | null;
  position?: number;
}

/** A category with the number of its threads that are not removed and its latest activity. */
export interface CategoryWithCounts extends Category {
  threadCount: number;
  lastActivityAt: Date | null;
}

/**
 * One discussion. body is the Markdown its author wrote. removedAt is set
 * when a moderator or the author removed it. lastActivityAt is the instant
 * of its latest reply, or of the thread when it has none.
 */
export interface Thread {
  id: string;
  createdAt: Date;
  categoryId: string;
  authorUserId: string;
  title: string;
  body: string;
  pinned: boolean;
  locked: boolean;
  editedAt: Date | null;
  removedAt: Date | null;
  removedByUserId: string | null;
  removedReason: string | null;
  lastActivityAt: Date;
}

/** A thread to add. */
export interface NewThread {
  categoryId: string;
  authorUserId: string;
  title: string;
  body: string;
}

/**
 * A thread as a list shows it, with no body. replyCount counts the replies
 * that are not removed. lastReplyUserId is who wrote the latest of them, or
 * null with no reply.
 */
export interface ThreadSummary {
  id: string;
  createdAt: Date;
  categoryId: string;
  categoryName: string;
  categorySlug: string;
  authorUserId: string;
  title: string;
  pinned: boolean;
  locked: boolean;
  removedAt: Date | null;
  lastActivityAt: Date;
  replyCount: number;
  lastReplyUserId: string | null;
}

/** Which threads a list reads. */
export interface ThreadFilter {
  categoryId?: string;

  /** Only threads of these categories. Left out, the threads of every category. */
  categoryIds?: string[];

  /** Removed threads are left out unless this is true. */
  includeRemoved?: boolean;

  /** The page, from 1. */
  page?: number;
  pageSize?: number;
}

/**
 * An answer to a thread. parentReplyId is the top-level reply it answers, or
 * null for a reply to the thread itself.
 */
export interface Reply {
  id: string;
  createdAt: Date;
  threadId: string;
  parentReplyId: string | null;
  authorUserId: string;
  body: string;
  editedAt: Date | null;
  removedAt: Date | null;
  removedByUserId: string | null;
  removedReason: string | null;
}

/** A reply to add. */
export interface NewReply {
  threadId: string;

  /** The reply being answered. An answer to a nested reply is placed under that reply's parent. */
  parentReplyId?: string | null;
  authorUserId: string;
  body: string;
}

/** How a person is shown, from the app's `user` hook. */
export interface DiscussUser {
  name: string;
  avatarUrl?: string | null;

  /** A short word beside the name, such as "Staff". */
  badge?: string | null;
}

/** A person as the pages show them. */
export interface Person {
  userId: string;
  name: string;
  avatarUrl: string | null;
  badge: string | null;
}

/** The color of a reference's state. They are the variants of the `@elements/ui` Badge. */
export type ReferenceVariant = "neutral" | "info" | "success" | "warning" | "danger" | "accent";

/**
 * Something a post refers to by a token, such as issue #12. The app's
 * `references` hook returns one for each token it knows and the current
 * person may see.
 */
export interface Reference {
  /** The token as written in the text, such as "#12". */
  token: string;

  /** Where the token links to. A path that starts with "/" or an http or https URL. */
  url: string;

  /** The title of what is referred to. */
  title: string;

  /** Where it stands, such as "Open". Shown as a badge. */
  state?: string;
  variant?: ReferenceVariant;
}

/** The post a reference was written in, as the `onReferenced` hook is given it. */
export interface ReferenceSource {
  threadId: string;

  /** The reply that holds the reference, or null when the thread's own body does. */
  replyId: string | null;

  /** The thread's title. */
  title: string;

  /** Who wrote or edited the post. */
  byUserId: string;
}

/** How many people left one reaction on a post, and whether the current person is one of them. */
export interface ReactionCount {
  kind: ReactionKind;
  count: number;
  mine: boolean;
}

/**
 * A thread's body or a reply as the thread page shows it. markdown is null
 * for a removed post: its text is not sent to the browser.
 */
export interface Post {
  /** The reply's id, or the thread's id for the thread's own body. */
  id: string;
  threadId: string;

  /** Null for the thread's own body. */
  replyId: string | null;
  author: Person;

  /** The body as written, for the edit box. Null when removed. */
  body: string | null;

  /** The body with each known reference made a link. Null when removed. */
  markdown: string | null;
  references: Reference[];
  createdAt: Date;
  ago: string;
  edited: boolean;
  removed: boolean;
  removedReason: string | null;
  reactions: ReactionCount[];

  /** Whether the current person wrote it. */
  mine: boolean;

  /** The replies under a top-level reply, the oldest first. */
  replies: Post[];
}

/** A thread as a row of a list shows it. */
export interface ThreadListItem {
  id: string;
  title: string;
  categoryName: string;

  /** The category's slug, which a list gives to its `links.category`. */
  categorySlug: string;
  author: Person;
  ago: string;
  pinned: boolean;
  locked: boolean;
  removed: boolean;
  replyCount: number;

  /** Who replied last, or null with no reply. */
  lastPoster: Person | null;
  lastAgo: string;
}

/** One search result: a thread, and the words around the match. */
export interface SearchHit {
  thread: ThreadListItem;

  /** The matching words of the thread or of one of its replies, as plain text. */
  excerpt: string;
}

/** The pages of a list: the page shown, from 1, how many pages there are, and how many rows in all. */
export interface Paging {
  page: number;
  pageCount: number;
  total: number;
}

/**
 * The link to a page of the list the browser is on: a query such as
 * "?page=2", which the browser adds to the address it has. words is what a
 * search page searched for, and it is kept as "q".
 */
export function pageQuery(page: number, words: string = ""): string {
  const params = new URLSearchParams();

  if (words !== "") {
    params.set("q", words);
  }

  params.set("page", String(Math.max(1, page)));

  return `?${params.toString()}`;
}

/** The part of a thread page's address that names one reply: "#reply-" and the reply's id. */
export function replyFragment(replyId: string): string {
  return `#reply-${replyId}`;
}

/**
 * The links of the row under a list page's header. Each page that shows the
 * row has them in its own links.
 */
export interface PageHeadLinks {
  /** The discussions page, for the tab of all threads. */
  discussions: string;

  /**
   * The page of the category with a slug, for that category's tab. With
   * null, for an app with no category page, the row has no tabs.
   */
  category: ((slug: string) => string) | null;

  /**
   * The search page, which the search box sends its words to as "q". The
   * search page leaves it out, and its search box asks the page's own
   * address. With null, for an app with no search page, the row has no
   * search box.
   */
  search?: string | null;
}

/** The links of a list of threads. */
export interface ThreadListLinks {
  /** The page of the thread with an id. */
  thread: (id: string) => string;

  /**
   * The page of the category with a slug. With null, for an app with no
   * category page, a row's category is text with no link.
   */
  category: ((slug: string) => string) | null;
}

/**
 * The two URLs a reply's notification email links to. The app builds each
 * from `getAppUrl()` and its own route of the thread page.
 */
export interface ReplyNotificationUrls {
  /** The reply on the thread's page: the thread page's URL and `replyFragment(reply.id)`. */
  replyUrl: string;

  /** The thread's page, where the person stops following. */
  threadUrl: string;
}

/**
 * What the `ReplyNotificationBody` email template shows: one reply, for a
 * person who follows its thread. `replyNotificationData` returns it.
 */
export interface ReplyNotificationData {
  /** A subject line for the email: "New reply in" and the thread's title. */
  subject: string;
  threadTitle: string;

  /** The name of the person who wrote the reply, at most 100 characters. */
  authorName: string;

  /** The start of the reply as its author wrote it, at most 600 characters. */
  excerpt: string;

  /** The URL of the reply on the thread's page. */
  replyUrl: string;

  /** The URL of the thread's page, where the person stops following. */
  threadUrl: string;
}

/** A category as the categories page lists it. */
export interface CategoryRow {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  archived: boolean;
  threadCount: number;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * How long ago an instant was, as a list shows it: "just now", "5m ago",
 * "3h ago", "4d ago", then the day, "Dec 4", with the year when it is not
 * this one.
 */
export function ago(at: Date, now: Date = new Date()): string {
  const seconds = Math.max(0, Math.floor((now.getTime() - at.getTime()) / 1000));

  if (seconds < 60) {
    return "just now";
  }

  if (seconds < 3600) {
    return `${Math.floor(seconds / 60)}m ago`;
  }

  if (seconds < 86400) {
    return `${Math.floor(seconds / 3600)}h ago`;
  }

  if (seconds < 86400 * 30) {
    return `${Math.floor(seconds / 86400)}d ago`;
  }

  const day = `${MONTHS[at.getUTCMonth()]} ${at.getUTCDate()}`;

  return at.getUTCFullYear() === now.getUTCFullYear() ? day : `${day}, ${at.getUTCFullYear()}`;
}

/** "1 reply", "2 replies". */
export function countText(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** A name as a URL slug: "Show and Tell" is "show-and-tell". */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** The first letters of a name, for an avatar with no image. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter((word) => word !== "");

  if (words.length === 0) {
    return "?";
  }

  const first = words[0][0];
  const last = words.length > 1 ? words[words.length - 1][0] : "";

  return (first + last).toUpperCase();
}

/** Whether a reference's URL is a path of this site or an http or https URL. */
export function safeReferenceUrl(url: string): boolean {
  return /^\/(?!\/)[^\s()<>"'\\]*$/.test(url) || /^https?:\/\/[^\s()<>"'\\]+$/.test(url);
}

/* Replaces each token in a piece of text that is not code. A token counts
   when it is not part of a longer word, so "#12" matches and "a#12" and
   "#123" do not match "#12". */
function linkTokens(text: string, references: Reference[]): string {
  let linked = text;

  for (const reference of references) {
    const escaped = reference.token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp(`(^|[\\s(>])${escaped}(?![\\w-])`, "g");

    linked = linked.replace(pattern, (_match, before: string) => {
      return `${before}[${reference.token.replace(/[\[\]]/g, "")}](${reference.url})`;
    });
  }

  return linked;
}

/**
 * Markdown with each known reference made a link to its URL. Fenced code and
 * inline code are left as written. A reference whose URL is not a path of
 * this site or an http or https URL is left as text.
 */
export function linkReferences(markdown: string, references: Reference[]): string {
  const usable = references.filter((reference) => safeReferenceUrl(reference.url) && reference.token.trim() !== "");

  if (usable.length === 0) {
    return markdown;
  }

  // The odd pieces are the code: a fenced block or an inline span.
  const pieces = markdown.split(/(```[\s\S]*?(?:```|$)|`[^`\n]*`)/);

  for (let index = 0; index < pieces.length; index += 2) {
    pieces[index] = linkTokens(pieces[index], usable);
  }

  return pieces.join("");
}

/**
 * The Markdown of a thread or a reply with each image written as a link:
 * `![a chart](https://example.com/chart.png)` becomes
 * `[a chart](https://example.com/chart.png)`. A page that shows what a
 * person wrote then loads no image from an address the person chose, and a
 * reader opens the address only by following the link. Text inside a code
 * span or a fenced code block is left as it was written. The words of an
 * image are 300 characters at most, and each line is read once.
 */
export function imagesAsLinks(markdown: string): string {
  let fenced = false;

  return markdown.split("\n").map((line) => {
    const start = line.trimStart();

    if (start.startsWith("```") || start.startsWith("~~~")) {
      fenced = !fenced;

      return line;
    }

    if (fenced || !line.includes("![")) {
      return line;
    }

    // The parts with an odd index are inside a code span.
    return line.split("`").map((part, index) => {
      return index % 2 === 1 ? part : part.replace(/!\[([^\]]{1,300})\]\(/g, "[$1](");
    }).join("`");
  }).join("\n");
}
