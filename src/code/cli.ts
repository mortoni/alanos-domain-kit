#!/usr/bin/env node
/**
 * `alanos-check-code`: the federation's code standard, for one repository.
 *
 *     alanos-check-code --baseline code-baseline.json
 *     alanos-check-code --baseline code-baseline.json --lower
 *     alanos-check-code --baseline code-baseline.json --adopt [--layout domain]
 *
 * It runs in the repository's root (or `--root <folder>`). The baseline's
 * path is always given: the command looks for nothing by itself. It exits 1
 * on any fault, each on its own line with what to do about it.
 */
import { runCodeCommand } from "./command.js";

try {
  const outcome = await runCodeCommand(process.argv.slice(2), process.cwd());
  for (const line of outcome.out) console.log(line);
  for (const line of outcome.err) console.error(line);
  process.exitCode = outcome.code;
} catch (error) {
  // Git that does not answer, a file that cannot be read: not a pass.
  console.error(
    `The code standard could not be checked: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exitCode = 1;
}
