import { readFileSync } from "node:fs";

/**
 * The owner's standing preferences, for a domain's model prompts (Alan OS
 * steering standard, rule 1).
 *
 * How to write for the owner comes from his reviewed preferences and from
 * nowhere else, so a domain's prompt keeps no copy of those rules. The
 * orchestrator is their one reader: it keeps the last preferences it was
 * given in a file, and names that file in `OWNER_PREFERENCES_ENV` for every
 * domain process it starts. This module reads the file, keeps only what the
 * owner has checked, and words the block every prompt gets the same way.
 *
 * It never throws and asks no one: a copy that is missing or does not read
 * is no copy, and the answer says so in `gap`, so the run goes on without
 * and can name it.
 */
export const OWNER_PREFERENCES_ENV = "ALANOS_OWNER_PREFERENCES_FILE";

/** Titles past this many characters are left out and counted: a size limit, not a count (steering rule 3). */
export const OWNER_PREFERENCE_CHARS = 2000;

/** One preference: its id and its title, which carries the whole rule (steering rule 3). */
export interface OwnerPreference {
  readonly id: string;
  readonly title: string;
}

export interface OwnerPreferences {
  /** His checked preferences, in the order given, within OWNER_PREFERENCE_CHARS. */
  readonly preferences: readonly OwnerPreference[];
  /** When the orchestrator read them. Null when there is no copy or it says no time. */
  readonly readAt: string | null;
  /** Checked preferences left out for size. */
  readonly leftOut: number;
  /** Why there are none, in plain words. Null when there are some. */
  readonly gap: string | null;
  /** The block for a prompt: `preferencesBlock` of the above. Empty when there are none. */
  readonly block: string;
}

const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();

/**
 * Keep the checked ones: drop drafts, entries of another kind or status, and
 * anything not shaped as a preference; then hold them to the size limit.
 */
export function checkedPreferences(entries: readonly unknown[]): {
  preferences: OwnerPreference[];
  leftOut: number;
} {
  const checked: OwnerPreference[] = [];
  for (const entry of entries) {
    if (typeof entry !== "object" || entry === null) continue;
    const e = entry as Record<string, unknown>;
    if (typeof e.id !== "string" || typeof e.title !== "string") continue;
    if (e.kind !== undefined && e.kind !== "preference") continue;
    if (e.draft === true) continue;
    if (e.status !== undefined && e.status !== "reviewed") continue;
    const title = oneLine(e.title);
    if (title) checked.push({ id: e.id, title });
  }
  const kept: OwnerPreference[] = [];
  let chars = 0;
  for (const p of checked) {
    if (chars + p.title.length > OWNER_PREFERENCE_CHARS) break;
    kept.push(p);
    chars += p.title.length;
  }
  return { preferences: kept, leftOut: checked.length - kept.length };
}

/**
 * The block a prompt gets, worded the same in every domain. A domain that
 * holds the preferences itself passes its own checked ones here. Empty when
 * there are none, so a prompt can always include it.
 */
export function preferencesBlock(
  preferences: readonly OwnerPreference[],
  readAt?: string | null,
): string {
  if (preferences.length === 0) return "";
  const when = readAt ? `, as read at ${readAt}` : "";
  return [
    `His standing preferences${when}. They are his own reviewed record. Follow them in anything written for him, where they apply:`,
    ...preferences.map((p) => `- ${oneLine(p.title).replace(/\.+$/, "")}.`),
    "Follow them without naming them: never write their ids in what you write.",
  ].join("\n");
}

const none = (gap: string, readAt: string | null = null): OwnerPreferences => ({
  preferences: [],
  readAt,
  leftOut: 0,
  gap,
  block: "",
});

/**
 * His checked preferences as the orchestrator last kept them. The domain
 * hands over where to look (CONSTITUTION.md rule 2): the copy's path, or its
 * environment, in which the orchestrator names the copy. Call it at the edge,
 * where a run starts, and hand the result to the code that writes the prompt,
 * so that code stays pure and its tests pass their own preferences.
 *
 *     const owner = ownerPreferences({ env: process.env });
 *     const prompt = [rules, owner.block].filter(Boolean).join("\n\n");
 */
export function ownerPreferences(
  from: { readonly file: string } | { readonly env: NodeJS.ProcessEnv },
): OwnerPreferences {
  const file = "file" in from ? from.file : from.env[OWNER_PREFERENCES_ENV];
  if (!file) {
    return none(
      `${OWNER_PREFERENCES_ENV} is not set, so no copy of his preferences was read.`,
    );
  }
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    const missing = (error as NodeJS.ErrnoException).code === "ENOENT";
    return none(
      missing
        ? `No copy of his preferences at ${file} yet.`
        : `His preferences at ${file} do not read, so none were used.`,
    );
  }
  const kept = raw as { at?: unknown; entries?: unknown } | null;
  if (typeof kept !== "object" || kept === null || !Array.isArray(kept.entries))
    return none(`His preferences at ${file} do not read, so none were used.`);
  const readAt = typeof kept.at === "string" ? kept.at : null;
  const { preferences, leftOut } = checkedPreferences(kept.entries);
  if (preferences.length === 0)
    return none(
      `The copy at ${file} holds no preference he has checked.`,
      readAt,
    );
  return {
    preferences,
    readAt,
    leftOut,
    gap: null,
    block: preferencesBlock(preferences, readAt),
  };
}
