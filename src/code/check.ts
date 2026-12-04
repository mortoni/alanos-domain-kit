/**
 * The code standard's check: a repository's files against its baseline.
 *
 * It fails on debt the baseline does not hold (a file over its ceiling, an
 * import pointing the wrong way) and on a baseline that is no longer true (a
 * file that grew, shrank, came under the ceiling or went). So the baseline
 * only shrinks, and the day it is empty the repository meets the standard.
 * Every fault says what to do about it, to an agent that has not read the
 * standard.
 */
import type { CodeBaseline } from "./baseline.js";
import { isTestFile, linesOf } from "./files.js";
import { layerBreaches, type Scanner } from "./layers.js";
import {
  CODE_STANDARD,
  LAYOUTS,
  STANDARD_DOC,
  type Ceilings,
  type CodeFault,
} from "./standard.js";

export interface CodeShapeInput {
  /** The repository's root folder. */
  readonly root: string;
  /** Repository-relative code files, as `listCodeFiles` gives them. */
  readonly files: readonly string[];
  readonly baseline: CodeBaseline;
  /** The standard's own unless a test says otherwise. */
  readonly ceilings?: Ceilings;
  /** How to bring this repository's baseline down, as a command to run. */
  readonly lowerWith?: string;
  /** For a test: where the import scanner comes from. */
  readonly scanner?: () => Promise<Scanner>;
}

export interface CodeShape {
  readonly faults: readonly CodeFault[];
  /** How many files were judged. */
  readonly judged: number;
  /** Every file over its ceiling now, data files left out, with its lines. */
  readonly over: Readonly<Record<string, number>>;
  /** Every import pointing the wrong way now, as `from -> target`. */
  readonly layerBreaches: readonly string[];
}

export async function checkCodeShape(
  input: CodeShapeInput,
): Promise<CodeShape> {
  const { root, files, baseline } = input;
  const ceilings = input.ceilings ?? CODE_STANDARD.ceilings;
  const LOWER = `Bring the baseline down: ${input.lowerWith ?? "run the check with --lower"}.`;
  const faults: CodeFault[] = [];
  const present = new Set(files);
  const over: Record<string, number> = {};

  for (const [path, why] of Object.entries(baseline.data)) {
    if (!present.has(path))
      faults.push({
        rule: "data",
        path,
        message: `${path}: the baseline names it as data and it is no longer a code file here. ${LOWER}`,
      });
    else if (why.trim() === "")
      faults.push({
        rule: "data",
        path,
        message: `${path}: the baseline names it as data and gives no reason. Say in words why it is data or generated and not logic, or take it out and split the file.`,
      });
    if (path in baseline.over)
      faults.push({
        rule: "data",
        path,
        message: `${path}: the baseline names it both as data and as a file over the ceiling. It is one or the other: take its line out of "over" if it is data, or out of "data" if it is logic.`,
      });
  }

  for (const path of files) {
    if (path in baseline.data) continue;
    const test = isTestFile(path, baseline.tests);
    const ceiling = test ? ceilings.test : ceilings.source;
    const lines = linesOf(root, path);
    const held = baseline.over[path];
    if (lines > ceiling) over[path] = lines;

    if (held === undefined) {
      if (lines > ceiling)
        faults.push({
          rule: "size",
          path,
          message: `${path}: ${lines} lines, over the ceiling of ${ceiling} for a ${test ? "test" : "source"} file. Split it by responsibility, each new file named for the one job it holds. The standard: ${STANDARD_DOC}.`,
        });
    } else if (lines > held)
      faults.push({
        rule: "size",
        path,
        message: `${path}: ${lines} lines, up from the ${held} its baseline holds. A file over the ceiling only shrinks: move one responsibility out to a file of its own before adding to this one. The standard: ${STANDARD_DOC}.`,
      });
    else if (lines <= ceiling)
      faults.push({
        rule: "baseline",
        path,
        message: `${path}: ${lines} lines, now within the ceiling of ${ceiling}. It leaves the baseline. ${LOWER}`,
      });
    else if (lines < held)
      faults.push({
        rule: "baseline",
        path,
        message: `${path}: ${lines} lines, down from the ${held} its baseline holds. The baseline follows it down. ${LOWER}`,
      });
  }

  for (const path of Object.keys(baseline.over))
    if (!present.has(path))
      faults.push({
        rule: "baseline",
        path,
        message: `${path}: the baseline holds it and it is no longer a code file here. If the file only moved, run git add on both paths so git sees the rename, then move its line in the baseline to the new path. Otherwise: ${LOWER}`,
      });

  const rule =
    baseline.layout === undefined ? undefined : LAYOUTS[baseline.layout];
  const breaches =
    rule === undefined
      ? []
      : await layerBreaches(root, files, rule, input.scanner);
  const heldBreaches = new Set(baseline.layerBreaches);
  for (const breach of breaches)
    if (!heldBreaches.has(breach.key))
      faults.push({
        rule: "layers",
        path: breach.from,
        message: `${breach.from}: imports ${breach.target}. ${breach.why}. Move what it needs inward, or hand it in from the outer layer. The standard: ${STANDARD_DOC}.`,
      });
  const now = new Set(breaches.map((breach) => breach.key));
  for (const key of baseline.layerBreaches)
    if (!now.has(key))
      faults.push({
        rule: "baseline",
        path: key.split(" -> ")[0] ?? key,
        message: `${key}: the baseline holds this import and it is gone. ${LOWER}`,
      });

  return {
    faults,
    judged: files.length,
    over,
    layerBreaches: breaches.map((breach) => breach.key),
  };
}

/** The baseline a repository starts with: everything it owes today. */
export function adoptedBaseline(
  shape: CodeShape,
  kept: Pick<CodeBaseline, "layout" | "tests" | "data">,
): CodeBaseline {
  return {
    ...(kept.layout === undefined ? {} : { layout: kept.layout }),
    tests: kept.tests,
    data: kept.data,
    over: shape.over,
    layerBreaches: shape.layerBreaches,
  };
}

/**
 * The baseline brought down to what is still owed. It never gains an entry
 * and no number in it ever rises: debt the baseline did not hold stays a
 * fault.
 */
export function loweredBaseline(
  baseline: CodeBaseline,
  shape: CodeShape,
  files: readonly string[],
): CodeBaseline {
  const present = new Set(files);
  const over: Record<string, number> = {};
  for (const [path, held] of Object.entries(baseline.over)) {
    const lines = shape.over[path];
    if (lines !== undefined) over[path] = Math.min(held, lines);
  }
  const now = new Set(shape.layerBreaches);
  return {
    ...(baseline.layout === undefined ? {} : { layout: baseline.layout }),
    tests: baseline.tests,
    data: Object.fromEntries(
      Object.entries(baseline.data).filter(([path]) => present.has(path)),
    ),
    over,
    layerBreaches: baseline.layerBreaches.filter((key) => now.has(key)),
  };
}
