/**
 * The check run on a real repository: its baseline file read, its files
 * listed by git, the result in words. Both the command and the test suite
 * call this, so they can never disagree about a repository.
 */
import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { writeFormatted } from "../format/write.js";
import {
  parseBaseline,
  serializeBaseline,
  type CodeBaseline,
} from "./baseline.js";
import {
  adoptedBaseline,
  checkCodeShape,
  loweredBaseline,
  type CodeShape,
} from "./check.js";
import { listCodeFiles } from "./files.js";
import { CODE_STANDARD, type Ceilings, type CodeFault } from "./standard.js";

export interface RepositoryCheck {
  /** The repository's root folder. */
  readonly root: string;
  /** Its baseline file, absolute or relative to the root. */
  readonly baseline: string;
  /** The standard's own unless a test says otherwise. */
  readonly ceilings?: Ceilings;
}

export interface RepositoryResult {
  readonly faults: readonly CodeFault[];
  /** One line saying what was judged and what the baseline still holds. */
  readonly summary: string;
}

const fileOf = (check: RepositoryCheck): string =>
  isAbsolute(check.baseline)
    ? check.baseline
    : join(check.root, check.baseline);

const unreadable = (check: RepositoryCheck, problems: string[]): CodeFault[] =>
  problems.map((problem) => ({
    rule: "baseline" as const,
    path: check.baseline,
    message: `${check.baseline}: ${problem}.`,
  }));

function summaryOf(baseline: CodeBaseline, shape: CodeShape): string {
  const count = (n: number, one: string, many: string): string =>
    `${n} ${n === 1 ? one : many}`;
  return [
    `Code standard ${CODE_STANDARD.version}: ${count(shape.judged, "code file", "code files")} judged`,
    `${count(Object.keys(baseline.over).length, "file", "files")} over the ceiling in the baseline`,
    `${count(Object.keys(baseline.data).length, "file", "files")} named as data`,
    `${count(baseline.layerBreaches.length, "import", "imports")} pointing the wrong way in the baseline`,
  ]
    .join(", ")
    .concat(".");
}

async function judged(
  check: RepositoryCheck,
  baseline: CodeBaseline,
): Promise<{ files: string[]; shape: CodeShape }> {
  const files = listCodeFiles(check.root);
  const shape = await checkCodeShape({
    root: check.root,
    files,
    baseline,
    ...(check.ceilings === undefined ? {} : { ceilings: check.ceilings }),
  });
  return { files, shape };
}

function read(
  check: RepositoryCheck,
): { baseline: CodeBaseline } | { faults: CodeFault[] } {
  const file = fileOf(check);
  if (!existsSync(file))
    return {
      faults: unreadable(check, [
        "there is no baseline file. A repository adopts the standard once, with --adopt",
      ]),
    };
  const parsed = parseBaseline(readFileSync(file, "utf8"));
  return "problems" in parsed
    ? { faults: unreadable(check, parsed.problems) }
    : parsed;
}

/** The check. Reads, and writes nothing. */
export async function checkRepository(
  check: RepositoryCheck,
): Promise<RepositoryResult> {
  const held = read(check);
  if ("faults" in held)
    return { faults: held.faults, summary: "The baseline could not be read." };
  const { shape } = await judged(check, held.baseline);
  return { faults: shape.faults, summary: summaryOf(held.baseline, shape) };
}

/**
 * Adoption: the baseline written from what the repository owes today. Once
 * only. With a baseline file already there it is refused, so adopting again
 * can never take new debt in. `kept` carries the layout and the repository's
 * own test prefixes and data files.
 */
export async function adoptRepository(
  check: RepositoryCheck,
  kept: Pick<CodeBaseline, "layout" | "tests" | "data">,
): Promise<RepositoryResult> {
  if (existsSync(fileOf(check)))
    return {
      faults: unreadable(check, [
        "it is already there, and a repository adopts the standard once. Use --lower to bring it down",
      ]),
      summary: "Nothing was written.",
    };
  const first = await judged(check, { ...kept, over: {}, layerBreaches: [] });
  const baseline = adoptedBaseline(first.shape, kept);
  await writeFormatted(check.root, fileOf(check), serializeBaseline(baseline));
  return checkRepository(check);
}

/**
 * The baseline brought down to what is still owed, then the check again.
 * New debt is still a fault after it: lowering never takes any in.
 */
export async function lowerRepository(
  check: RepositoryCheck,
): Promise<RepositoryResult> {
  const held = read(check);
  if ("faults" in held)
    return { faults: held.faults, summary: "Nothing was written." };
  const { files, shape } = await judged(check, held.baseline);
  const lowered = loweredBaseline(held.baseline, shape, files);
  if (serializeBaseline(lowered) !== serializeBaseline(held.baseline))
    await writeFormatted(check.root, fileOf(check), serializeBaseline(lowered));
  return checkRepository(check);
}
