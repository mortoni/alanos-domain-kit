/**
 * The check run on a real repository: its baseline file read, its files
 * listed by git, the result in words. Both the command and the test suite
 * call this, so they can never disagree about a repository.
 */
import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, join, relative, sep } from "node:path";
import { writeFormatted } from "../format/write.js";
import {
  baselineGrowth,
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
import {
  committedTexts,
  everHeld,
  ignored,
  renamedSinceCommit,
} from "./history.js";
import type { Scanner } from "./layers.js";
import {
  CODE_STANDARD,
  STANDARD_DOC,
  type Ceilings,
  type CodeFault,
} from "./standard.js";

export interface RepositoryCheck {
  /** The repository's root folder. */
  readonly root: string;
  /** Its baseline file, absolute or relative to the root. */
  readonly baseline: string;
  /** The standard's own unless a test says otherwise. */
  readonly ceilings?: Ceilings;
  /** For a test: where the import scanner comes from. */
  readonly scanner?: () => Promise<Scanner>;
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

/** The baseline's path as git names it, or nothing for a file outside the repository. */
function inGit(check: RepositoryCheck): string | undefined {
  const path = relative(check.root, fileOf(check));
  return path.startsWith("..") || isAbsolute(path)
    ? undefined
    : path.split(sep).join("/");
}

/** The command an agent runs here, whatever started the check. */
const command = (check: RepositoryCheck, flag: string): string =>
  `\`pnpm exec alanos-check-code --baseline ${check.baseline} ${flag}\` in the repository's root`;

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
    baseline.layout === undefined
      ? "layers not judged (the baseline names no layout)"
      : `layers judged as "${baseline.layout}", ${count(baseline.layerBreaches.length, "import", "imports")} pointing the wrong way in the baseline`,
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
    lowerWith: command(check, "--lower"),
    ...(check.ceilings === undefined ? {} : { ceilings: check.ceilings }),
    ...(check.scanner === undefined ? {} : { scanner: check.scanner }),
  });
  return { files, shape };
}

/**
 * What the baseline gained since the last commit. Git is the memory here: a
 * number raised by hand, an entry typed in, a layout taken out all pass the
 * file's own rules, and none of them passes this.
 */
function grown(check: RepositoryCheck, baseline: CodeBaseline): CodeFault[] {
  const path = inGit(check);
  if (path === undefined) return [];
  for (const text of committedTexts(check.root, path)) {
    const parsed = parseBaseline(text);
    if ("problems" in parsed) continue;
    // Renames are only asked of git when something was gained: an ordinary
    // check compares two small files and never has git walk the checkout.
    const gains =
      baselineGrowth(parsed.baseline, baseline).length === 0
        ? []
        : baselineGrowth(
            parsed.baseline,
            baseline,
            renamedSinceCommit(check.root),
          );
    return gains.map((gain) => ({
      rule: "baseline" as const,
      path: check.baseline,
      message: `${check.baseline}: ${gain} since it was last committed. A baseline only shrinks, and an entry moves only with a file git sees as renamed: undo that edit, then split the file or fix the import instead. If this is a file you renamed and git does not see the rename because the file changed too much, commit the rename by itself first and the rewrite after it. The standard: ${STANDARD_DOC}.`,
    }));
  }
  return [];
}

const OUTSIDE =
  "the baseline file must be inside the repository, where git remembers it. Give its path from the repository's root";
const IGNORED =
  "the baseline must be a file git tracks, and git is told to ignore this one. Take it out of .gitignore";

/** Why git could not remember this baseline, if it could not. */
function unremembered(check: RepositoryCheck): string | undefined {
  const path = inGit(check);
  if (path === undefined) return OUTSIDE;
  return ignored(check.root, path) ? IGNORED : undefined;
}

function read(
  check: RepositoryCheck,
): { baseline: CodeBaseline } | { faults: CodeFault[] } {
  const file = fileOf(check);
  const why = unremembered(check);
  if (why !== undefined) return { faults: unreadable(check, [why]) };
  if (!existsSync(file)) {
    const path = inGit(check);
    return {
      faults: unreadable(check, [
        path !== undefined && everHeld(check.root, path)
          ? `the baseline file is gone, and git has held one. Bring it back (\`git checkout HEAD -- ${path}\`, or from the commit that last had it). A repository adopts the standard once, and this one already has`
          : `there is no baseline file. A repository that never had one adopts the standard once: ${command(check, "--adopt")} (add \`--layout domain\` for a domain, so its layers are judged)`,
      ]),
    };
  }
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
  return {
    faults: [...grown(check, held.baseline), ...shape.faults],
    summary: summaryOf(held.baseline, shape),
  };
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
  const why = unremembered(check);
  const path = inGit(check);
  if (why !== undefined || path === undefined)
    return {
      faults: unreadable(check, [why ?? OUTSIDE]),
      summary: "Nothing was written.",
    };
  if (existsSync(fileOf(check)) || everHeld(check.root, path))
    return {
      faults: unreadable(check, [
        `this repository already adopted the standard, and it adopts once (the baseline file is there, or git has held one). To bring the baseline down, run ${command(check, "--lower")}`,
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
