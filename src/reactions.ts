import { db } from "@elements/app";
import { REACTION_KINDS, ReactionCount, ReactionKind } from "./models";
import { findReply, findThread } from "./threads";

interface ReactionRow {
  replyId: string | null;
  kind: ReactionKind;
  count: number;
  mine: boolean;
}

/**
 * Adds a person's reaction to a thread, or to one of its replies, and takes
 * it away when the person already left it. Returns whether the reaction is
 * now on the post.
 *
 * @server
 */
export function toggleReaction(threadId: string, replyId: string | null, userId: string, kind: ReactionKind): boolean {
  const thread = findThread(threadId);
  const reply = replyId === null ? null : findReply(replyId);

  return db.tx(() => {
    const removed = db.query<{ id: string }>`
      delete from communityDiscuss.reactions
      where
        threadId = ${thread.id}
        and replyId is not distinct from ${reply?.id ?? null}::uuid
        and userId = ${userId}
        and kind = ${kind}::communityDiscuss.reactionKind
      returning id
    `;

    if (!removed.empty()) {
      return false;
    }

    db.query`
      insert into communityDiscuss.reactions (
        threadId,
        replyId,
        userId,
        kind
      ) values (
        ${thread.id},
        ${reply?.id ?? null}::uuid,
        ${userId},
        ${kind}::communityDiscuss.reactionKind
      )
    `;

    return true;
  });
}

/**
 * The reactions of a thread and of each of its replies, counted. The key is
 * the reply's id, or "" for the thread's own body. viewerUserId marks the
 * reactions that person left. Each list is in the picker's order.
 *
 * @server
 */
export function reactionCounts(threadId: string, viewerUserId: string | null): Map<string, ReactionCount[]> {
  const rows = db.query<ReactionRow>`
    select
      x.replyId,
      x.kind,
      count(*)::int as count,
      coalesce(bool_or(x.userId = ${viewerUserId}::uuid), false) as mine
    from communityDiscuss.reactions x
    where x.threadId = ${threadId}
    group by
      x.replyId,
      x.kind
  `.all();

  const counts = new Map<string, ReactionCount[]>();

  for (const kind of REACTION_KINDS) {
    for (const row of rows) {
      if (row.kind !== kind) {
        continue;
      }

      const key = row.replyId ?? "";
      const list = counts.get(key) ?? [];

      list.push({ kind: row.kind, count: row.count, mine: row.mine });
      counts.set(key, list);
    }
  }

  return counts;
}
