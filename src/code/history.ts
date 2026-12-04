/**
 * What git remembers of a repository's baseline file.
 *
 * A baseline only shrinks, and the file alone cannot prove that: it can be
 * deleted and written again, or edited by hand. Git can. These two reads are
 * all the check asks of history, and each answers "nothing" where git has
 * nothing to say (no commit yet, a file outside the repository).
 */
import { execFileSync } from "node:child_process";

function git(root: string, args: readonly string[]): string | undefined {
  try {
    return execFileSync("git", [...args], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return undefined;
  }
}

/** Whether git holds the file now or ever committed it, on any line it can see. */
export function everHeld(root: string, path: string): boolean {
  const staged = git(root, ["ls-files", "--", path]);
  if (staged !== undefined && staged.trim() !== "") return true;
  const logged = git(root, ["log", "--all", "-1", "--format=%H", "--", path]);
  return logged !== undefined && logged.trim() !== "";
}

/** The file's text in the last commit, if it was there. */
export function lastCommitted(root: string, path: string): string | undefined {
  return git(root, ["show", `HEAD:${path}`]);
}
