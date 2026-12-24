import { NotFoundError } from "@elements/app";

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Whether a value is a row id as Postgres returns it: text, a UUID in
 * lowercase with its four dashes. Any other value names no row.
 */
export function isId(value: unknown): value is string {
  return typeof value === "string" && ID.test(value);
}

/**
 * The id of a row an rpc function or a page was sent, or a NotFoundError
 * with `missing`, the text an id no row has answers. Each rpc function and
 * the thread page call it once, before the authorize hook is asked, and
 * pass the id it returns on: the id the hook is asked about, the id looked
 * up and the id written are one value. A list, an object, a number and an
 * id with spaces, in capitals or in braces are refused and never converted.
 */
export function sentId(value: unknown, missing: string): string {
  if (!isId(value)) {
    throw new NotFoundError(missing);
  }

  return value;
}

/** The id of a row that may be left out: null for null and for nothing, and otherwise as sentId. */
export function sentIdOrNull(value: unknown, missing: string): string | null {
  return value === null || value === undefined ? null : sentId(value, missing);
}
