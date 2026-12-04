/**
 * Which files the code standard judges, and how long each is.
 *
 * The list is git's own: what the repository tracks, a file added and not
 * yet committed included. A file git has not been told of is not judged
 * until it is added. So nothing ignored is ever walked (`node_modules`,
 * build output), and neither is a stray folder that merely sits in the
 * checkout, such as another checkout made inside it. The one exception is a
 * repository git holds nothing of yet (made a moment ago, before its first
 * `git add`): it is judged by what git would track. A private folder is
 * never opened, whatever it holds, and neither is anything reached through
 * a link.
 */
import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { PRIVATE_FOLDERS } from "../private-folders.js";
import { CODE_EXTENSIONS } from "./standard.js";

/** Private folders sit at the repository's top level (VIS-S4). */
const PRIVATE: ReadonlySet<string> = new Set(PRIVATE_FOLDERS);

export function isCodeFile(path: string): boolean {
  const parts = path.split("/");
  // Lower case, because the owner's disk does not tell `Data` from `data`.
  if (PRIVATE.has((parts[0] ?? "").toLowerCase())) return false;
  if (parts.includes("node_modules")) return false;
  return CODE_EXTENSIONS.some((extension) => path.endsWith(extension));
}

function tracked(root: string, ...args: string[]): string[] {
  try {
    return execFileSync("git", ["ls-files", "-z", ...args], {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 256 * 1024 * 1024,
      // git's own words go into the error below, not onto the page.
      stdio: ["ignore", "pipe", "pipe"],
    })
      .split("\0")
      .filter((path) => path !== "");
  } catch (error) {
    const said = error instanceof Error ? error.message : String(error);
    throw new Error(
      `git does not answer in ${root}. The code standard judges the files git tracks, so the folder must be a git repository: run \`git init\` there first. (${said.trim().split("\n").pop() ?? ""})`,
    );
  }
}

/**
 * Repository-relative paths of every code file, sorted. Throws when git does
 * not answer: a check that cannot list the files has not passed.
 */
export function listCodeFiles(root: string): string[] {
  let paths = tracked(root, "--cached");
  if (paths.length === 0)
    paths = tracked(
      root,
      "--others",
      "--exclude-standard",
      "--",
      ".",
      // Git itself stays out of the private folders, not only this filter.
      ...PRIVATE_FOLDERS.map((folder) => `:(exclude,icase)${folder}`),
    );
  const home = realpathSync(root);
  const files = new Set<string>();
  for (const path of paths) {
    if (!isCodeFile(path)) continue;
    const file = join(root, path);
    // Tracked and deleted, a folder, or a link: none is a file to read here.
    if (!lstatSync(file, { throwIfNoEntry: false })?.isFile()) continue;
    // A folder on the way that is a link leads somewhere git did not list.
    if (realpathSync(file) !== join(home, path)) continue;
    files.add(path);
  }
  return [...files].sort();
}

const TEST_FOLDERS: ReadonlySet<string> = new Set([
  "tests",
  "test",
  "__tests__",
  "Tests",
]);
const TEST_NAME = /(\.(test|spec)\.[^./]+|Tests\.swift)$/;

/**
 * A test file is judged against the test ceiling. `also` holds the
 * repository's own prefixes (a `demo/` folder of invented data, say).
 */
export function isTestFile(path: string, also: readonly string[]): boolean {
  if (also.some((prefix) => path.startsWith(prefix))) return true;
  const parts = path.split("/");
  const name = parts.pop() ?? "";
  return parts.some((part) => TEST_FOLDERS.has(part)) || TEST_NAME.test(name);
}

/** Lines as an editor numbers them: a last line with no newline still counts. */
export function countLines(text: string): number {
  if (text === "") return 0;
  let lines = 0;
  for (let at = text.indexOf("\n"); at !== -1; at = text.indexOf("\n", at + 1))
    lines += 1;
  return text.endsWith("\n") ? lines : lines + 1;
}

export function linesOf(root: string, path: string): number {
  return countLines(readFileSync(join(root, path), "utf8"));
}
