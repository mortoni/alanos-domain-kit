/**
 * Outside text (Alan OS constitution 1.75, MAN-S27): the kinds of text a read
 * can return that someone other than the owner and the domain's own code
 * wrote, or that a model wrote from such text. A domain declares them on each
 * read that carries such text and on no action; a read without them says
 * nothing, never that what it returns is clean. The runtime's untrusted-text
 * inventory reads them from the manifest.
 *
 * The kinds are the manifest schema's (AlanOS
 * `schemas/domain-manifest.schema.json`, `$defs.capability.outsideText`); a
 * new kind is added there by amendment first, then here.
 */
export const OUTSIDE_TEXT_KINDS = [
  /** Messages others sent. */
  "mail",
  /** What others said, transcribed. */
  "speech",
  /** Web pages and search results. */
  "web",
  /** Articles, posts, release notes and events others publish. */
  "feeds",
  /** Documents others issued, or that the owner filed from elsewhere. */
  "documents",
  /** Job ads and other listings. */
  "listings",
  /** The text of a book. */
  "books",
  /** Package advisories and audit output. */
  "advisories",
] as const;

export type OutsideTextKind = (typeof OUTSIDE_TEXT_KINDS)[number];

const KNOWN: ReadonlySet<string> = new Set(OUTSIDE_TEXT_KINDS);

/**
 * What is wrong with a capability's outsideText, or undefined when nothing is:
 * declared on an action, empty, repeated, or a kind the schema does not name.
 */
export function outsideTextProblem(
  name: string,
  kind: "read" | "action",
  declared: unknown,
): string | undefined {
  if (declared === undefined) return undefined;
  if (kind === "action") {
    return `${name} is an action and declares outsideText; only a read carries outside text (MAN-S27).`;
  }
  if (!Array.isArray(declared) || declared.length === 0) {
    return `${name} declares outsideText that is not a list of at least one kind; leave it out when the read carries none.`;
  }
  const unknown = declared.filter(
    (k) => typeof k !== "string" || !KNOWN.has(k),
  );
  if (unknown.length > 0) {
    return `${name} declares outsideText kinds the manifest schema does not name: ${unknown.map(String).join(", ")}. Known: ${OUTSIDE_TEXT_KINDS.join(", ")}.`;
  }
  if (new Set(declared).size !== declared.length) {
    return `${name} names an outsideText kind twice.`;
  }
  return undefined;
}
