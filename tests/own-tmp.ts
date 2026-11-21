/**
 * Each test run gets a temp folder of its own, and it goes when the run ends.
 *
 * vitest's `globalSetup` (vitest.config.ts). On 21 Nov 2026, 8,839 test
 * folders were found left in the temp folder test runs were given, across the
 * federation, and the federation backup was sweeping them. The folder is made
 * under the temp the run was given, and TMPDIR points there before vitest
 * starts the test files' workers, so they and whatever they start write there.
 * It is removed when the run ends, or when vitest's own process exits.
 */
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const KEYS = ["TMPDIR", "TMP", "TEMP"] as const;

/** Removes the run's folder, read-only folders in it included. */
function remove(dir: string): void {
  if (!existsSync(dir)) return;
  try {
    rmSync(dir, { recursive: true, force: true, maxRetries: 2 });
    return;
  } catch {
    // a folder in it is read-only: open each, then again
  }
  const openUp = (p: string): void => {
    try {
      chmodSync(p, 0o700);
      for (const e of readdirSync(p, { withFileTypes: true }))
        if (e.isDirectory()) openUp(join(p, e.name));
    } catch {
      // best effort
    }
  };
  openUp(dir);
  try {
    rmSync(dir, { recursive: true, force: true, maxRetries: 2 });
  } catch (e) {
    process.stderr.write(`own-tmp: ${dir} was left: ${(e as Error).message}\n`);
  }
}

export default function ownTmp(): () => void {
  const dir = mkdtempSync(join(tmpdir(), "alanos-tests-"));
  const before = KEYS.map((k) => [k, process.env[k]] as const);
  for (const k of KEYS) process.env[k] = dir;
  const done = (): void => remove(dir);
  process.once("exit", done);
  return () => {
    done();
    for (const [k, v] of before) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  };
}
