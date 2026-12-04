/**
 * The `alanos-check-code` command as a function: its arguments in, what it
 * prints and its exit code out. The command file itself only calls this.
 */
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import {
  adoptRepository,
  checkRepository,
  lowerRepository,
  type RepositoryResult,
} from "./repository.js";
import { LAYOUTS } from "./standard.js";

export interface CommandOutcome {
  /** 0 the standard holds, 1 a fault, 2 the command was not understood. */
  readonly code: 0 | 1 | 2;
  readonly out: readonly string[];
  readonly err: readonly string[];
}

export const USAGE =
  "Usage: alanos-check-code --baseline <file> [--root <folder>] [--lower | --adopt [--layout <name>]]\n  <file> is read from the repository's root, which is the current folder unless --root names it.";

const misuse = (...err: string[]): CommandOutcome => ({
  code: 2,
  out: [],
  err: [...err, USAGE],
});

export async function runCodeCommand(
  argv: readonly string[],
  cwd: string,
): Promise<CommandOutcome> {
  let values;
  try {
    ({ values } = parseArgs({
      args: [...argv],
      options: {
        baseline: { type: "string" },
        root: { type: "string" },
        lower: { type: "boolean", default: false },
        adopt: { type: "boolean", default: false },
        layout: { type: "string" },
      },
    }));
  } catch (error) {
    return misuse(error instanceof Error ? error.message : String(error));
  }
  if (values.baseline === undefined) return misuse("--baseline is required.");
  if (values.lower && values.adopt)
    return misuse("--lower and --adopt do not go together.");
  if (
    values.layout !== undefined &&
    !(values.adopt && Object.hasOwn(LAYOUTS, values.layout))
  )
    return misuse(
      `--layout goes with --adopt and is one of: ${Object.keys(LAYOUTS).join(", ")}.`,
    );

  const check = {
    root: resolve(cwd, values.root ?? "."),
    baseline: values.baseline,
  };
  let result: RepositoryResult;
  if (values.adopt)
    result = await adoptRepository(check, {
      ...(values.layout === undefined ? {} : { layout: values.layout }),
      tests: [],
      data: {},
    });
  else if (values.lower) result = await lowerRepository(check);
  else result = await checkRepository(check);

  if (result.faults.length === 0)
    return { code: 0, out: [result.summary], err: [] };
  const count = result.faults.length;
  return {
    code: 1,
    out: [],
    err: [
      ...result.faults.map((fault) => fault.message),
      "",
      `${count} ${count === 1 ? "fault" : "faults"} against the code standard.`,
    ],
  };
}
