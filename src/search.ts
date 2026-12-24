import { db } from "@elements/app";
import { discussOptions } from "./configure";
import { ThreadSummary } from "./models";
import { threadSummaries } from "./threads";

/** A thread the search found, with the words around the match. */
export interface SearchRow extends ThreadSummary {
  excerpt: string;
}

/** One page of search results and how many threads matched. */
export interface SearchResult {
  total: number;
  rows: SearchRow[];
}

/**
 * Searches the titles and bodies of threads and the bodies of replies with
 * Postgres full-text search. The words are read as a search engine reads
 * them: quotes for a phrase, a minus to leave a word out. A thread is
 * returned once, with the words around its strongest match, the strongest
 * match first. Removed threads and removed replies are not searched. With
 * `categoryIds`, only the threads of those categories are searched.
 *
 * @server
 */
export function searchThreads(
  words: string,
  page: number = 1,
  pageSize: number = discussOptions().pageSize,
  categoryIds: string[] | null = null,
): SearchResult {
  const query = words.trim();

  if (query === "" || categoryIds?.length === 0) {
    return { total: 0, rows: [] };
  }

  const offset = (Math.max(1, page) - 1) * pageSize;

  const rows = db.query<SearchRow & { total: number }>`
    with asked as (
      select websearch_to_tsquery('english', ${query}) as q
    ),
    matches as (
      select
        t.id as threadId,
        ts_rank(t.searchVector, asked.q) as rank,
        ts_headline('english', t.body, asked.q, 'MaxWords=30, MinWords=12, StartSel="", StopSel=""') as excerpt
      from communityDiscuss.threads t
      cross join asked
      where
        t.removedAt is null
        and t.searchVector @@ asked.q

      union all

      select
        r.threadId,
        ts_rank(r.searchVector, asked.q) * 0.5 as rank,
        ts_headline('english', r.body, asked.q, 'MaxWords=30, MinWords=12, StartSel="", StopSel=""') as excerpt
      from communityDiscuss.replies r
      join communityDiscuss.threads t on t.id = r.threadId
      cross join asked
      where
        r.removedAt is null
        and t.removedAt is null
        and r.searchVector @@ asked.q
    ),
    strongest as (
      select distinct on (m.threadId)
        m.threadId,
        m.rank,
        m.excerpt
      from matches m
      order by
        m.threadId,
        m.rank desc
    )
    select
      s.*,
      strongest.excerpt,
      (count(*) over ())::int as total
    from strongest
    join (${threadSummaries()}) s on s.id = strongest.threadId
    where ${categoryIds}::uuid[] is null or s.categoryId = any(${categoryIds}::uuid[])
    order by
      strongest.rank desc,
      s.lastActivityAt desc,
      s.id desc
    limit ${pageSize}
    offset ${offset}
  `.all();

  return {
    total: rows.length === 0 ? 0 : rows[0].total,
    rows,
  };
}
