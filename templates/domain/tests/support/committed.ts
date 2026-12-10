import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

/**
 * Whether git tracks this file or folder of the repository. A test that checks a committed file which is not code (a
 * record, the image's build files, the workflow, the logo) runs only where that file is committed. The autopilot's
 * closed domain check holds only the code (the runtime's DOMAIN_CODE) in an index of its own, so there such a test is
 * skipped and says why; in his checkout and in the landing queue it runs. A file git tracks that is missing from the
 * disk still fails its test.
 */
export function isCommitted(relativePath: string): boolean {
  try {
    execFileSync("git", ["ls-files", "--error-unmatch", "--", relativePath], {
      cwd: root,
      stdio: "ignore",
    });
    return true;
  } catch {
    return false;
  }
}

/** Skips the running test, saying why, where `relativePath` is not committed. */
export function skipUnlessCommitted(
  context: { skip: (condition: boolean, note?: string) => void },
  relativePath: string,
): void {
  context.skip(!isCommitted(relativePath), `${relativePath} is not committed here: the closed check holds only code`);
}
