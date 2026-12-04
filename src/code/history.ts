/**
 * What git remembers of a repository's baseline file, and of its renames.
 *
 * A baseline only shrinks, and the file alone cannot prove that: it can be
 * deleted and written again, or edited by hand. Git can. These reads are all
 * the check asks of history, and each answers "nothing" where git has
 * nothing to say (no commit yet). Every path is the repository root's own,
 * which need not be git's top folder.
 */
import { execFileSync } from "node:child_process";
import { PRIVATE_FOLDERS } from "../private-folders.js";

function git(root: string, args: readonly string[]): string | undefined {
  try {
    return execFileSync("git", [...args], {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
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

/** Whether git is told to ignore the file, so it would never remember it. */
export function ignored(root: string, path: string): boolean {
  return git(root, ["check-ignore", "-q", "--", path]) !== undefined;
}

/**
 * The file's text in each of the last commits that touched it, newest first.
 * The caller takes the first it can read, so one broken commit of the file
 * never leaves the check with nothing to compare against.
 */
export function* committedTexts(root: string, path: string): Generator<string> {
  const commits = git(root, ["log", "-20", "--format=%H", "--", path]) ?? "";
  for (const commit of commits.split("\n").filter((line) => line !== "")) {
    // `./` reads the path from this folder, not from git's top folder.
    const text = git(root, ["show", `${commit}:./${path}`]);
    if (text !== undefined) yield text;
  }
}

/**
 * Files git sees as renamed since the last commit, new path to old path. A
 * file deleted while another is added is no rename unless git finds them
 * alike, which is the point: an entry may follow its file and nothing else.
 *
 * To compare the working tree with the last commit git looks at every
 * tracked file it is pointed at, and reads one that changed. A domain tracks
 * its private folders, so git is pointed away from them: it never looks at a
 * file there, and a rename inside one is none of the check's business.
 */
export function renamedSinceCommit(root: string): Map<string, string> {
  const out =
    git(root, [
      "diff",
      "-M",
      "--name-status",
      "-z",
      "--relative",
      "HEAD",
      "--",
      ".",
      ...PRIVATE_FOLDERS.map((folder) => `:(exclude,icase)${folder}`),
    ]) ?? "";
  const parts = out.split("\0");
  const renamed = new Map<string, string>();
  for (let at = 0; at < parts.length;) {
    const status = parts[at] ?? "";
    if (status.startsWith("R") || status.startsWith("C")) {
      const [from, to] = [parts[at + 1], parts[at + 2]];
      if (status.startsWith("R") && from !== undefined && to !== undefined)
        renamed.set(to, from);
      at += 3;
    } else at += 2;
  }
  return renamed;
}
