/**
 * A repository's code baseline: what it owes the standard, written down.
 *
 * The file is the repository's own and arrives by its path. It names the
 * files that were over the ceiling when the repository adopted the standard,
 * each with its size then, and the imports that pointed the wrong way. It
 * only shrinks: the check fails on a new entry's worth of debt, and on an
 * entry that is no longer true.
 */
import { LAYOUTS } from "./standard.js";

export interface CodeBaseline {
  /** A layout from `LAYOUTS`, for the layer rule. Absent: layers not judged. */
  readonly layout?: string;
  /** The repository's own test prefixes, beside the usual test folders. */
  readonly tests: readonly string[];
  /** A file over its ceiling, and the lines it may not pass. */
  readonly over: Readonly<Record<string, number>>;
  /** A file that is data or generated, not logic, and why. Not sized. */
  readonly data: Readonly<Record<string, string>>;
  /** An import that points the wrong way, as `from -> target`. */
  readonly layerBreaches: readonly string[];
}

export const EMPTY_BASELINE: CodeBaseline = {
  tests: [],
  over: {},
  data: {},
  layerBreaches: [],
};

const KEYS = new Set(["layout", "tests", "over", "data", "layerBreaches"]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

/**
 * The baseline a file's text holds, or the reasons it holds none. Strict on
 * purpose: a key or a value the check does not know is refused, never read
 * past, so a typing slip cannot switch a rule off.
 */
export function parseBaseline(
  text: string,
): { baseline: CodeBaseline } | { problems: string[] } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { problems: ["it is not JSON"] };
  }
  if (!isRecord(raw)) return { problems: ["it is not a JSON object"] };

  const problems: string[] = [];
  for (const key of Object.keys(raw))
    if (!KEYS.has(key)) problems.push(`"${key}" is not a key it knows`);

  const layout = raw["layout"];
  if (
    layout !== undefined &&
    !(typeof layout === "string" && Object.hasOwn(LAYOUTS, layout))
  )
    problems.push(
      `"layout" must be one of: ${Object.keys(LAYOUTS).join(", ")}`,
    );

  const tests = raw["tests"] ?? [];
  if (!isStrings(tests) || tests.some((prefix) => !prefix.endsWith("/")))
    problems.push(
      `"tests" must be a list of folder prefixes, each ending in "/" (as "demo/")`,
    );

  const over = raw["over"] ?? {};
  if (!isRecord(over)) problems.push(`"over" must give each path its lines`);
  else
    for (const [path, lines] of Object.entries(over))
      if (!(Number.isInteger(lines) && (lines as number) > 0))
        problems.push(`"over" must give ${path} a whole number of lines`);

  const data = raw["data"] ?? {};
  if (!isRecord(data)) problems.push(`"data" must give each path its reason`);
  else
    for (const [path, why] of Object.entries(data))
      if (typeof why !== "string")
        problems.push(`"data" must give ${path} its reason in words`);

  const layerBreaches = raw["layerBreaches"] ?? [];
  if (!isStrings(layerBreaches))
    problems.push(`"layerBreaches" must be a list of "from -> target" lines`);

  if (problems.length > 0) return { problems };
  return {
    baseline: {
      ...(typeof layout === "string" ? { layout } : {}),
      tests: tests as string[],
      over: over as Record<string, number>,
      data: data as Record<string, string>,
      layerBreaches: layerBreaches as string[],
    },
  };
}

const sorted = <T>(record: Readonly<Record<string, T>>): Record<string, T> =>
  Object.fromEntries(
    Object.entries(record).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  );

/** The baseline as its file's text: every key present, every list in order. */
export function serializeBaseline(baseline: CodeBaseline): string {
  return `${JSON.stringify(
    {
      ...(baseline.layout === undefined ? {} : { layout: baseline.layout }),
      tests: [...baseline.tests].sort(),
      over: sorted(baseline.over),
      data: sorted(baseline.data),
      layerBreaches: [...baseline.layerBreaches].sort(),
    },
    null,
    2,
  )}\n`;
}

/**
 * What a baseline gained against an earlier one, in words. A baseline only
 * shrinks, so each line here is a fault. An entry may move with its file (a
 * rename): a new path is let through when an old one of at least its size
 * went in the same change. A test prefix or a data file may be added; those
 * are the reviewer's to weigh.
 */
export function baselineGrowth(
  before: CodeBaseline,
  now: CodeBaseline,
): string[] {
  const grew: string[] = [];
  if (before.layout !== undefined && now.layout !== before.layout)
    grew.push(
      `its layout was "${before.layout}" and is now ${now.layout === undefined ? "gone" : `"${now.layout}"`}, which would stop its layers being judged`,
    );

  const gone = Object.entries(before.over)
    .filter(([path]) => !(path in now.over))
    .map(([, lines]) => lines)
    .sort((a, b) => a - b);
  for (const [path, lines] of Object.entries(now.over)) {
    const held = before.over[path];
    if (held !== undefined) {
      if (lines > held)
        grew.push(`${path} was raised from ${held} to ${lines}`);
      continue;
    }
    const moved = gone.findIndex((size) => size >= lines);
    if (moved === -1) grew.push(`${path} was added`);
    else gone.splice(moved, 1);
  }

  const held = new Set(before.layerBreaches);
  const kept = new Set(now.layerBreaches);
  const added = now.layerBreaches.filter((key) => !held.has(key));
  const left = before.layerBreaches.filter((key) => !kept.has(key)).length;
  for (const key of added.slice(left)) grew.push(`the import ${key} was added`);
  return grew;
}
