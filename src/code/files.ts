/**
 * Which files the code standard judges, and how long each is.
 *
 * The list is git's own: what the repository tracks, a file added and not
 * yet committed included. A file git has not been told of is not judged
 * until it is added. So nothing ignored is ever walked (`node_modules`,
 * build output), and neither is a stray folder that merely sits in the
 * checkout, such as another checkout made inside it. A private folder is
 * never opened, whatever it holds.
 */
import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PRIVATE_FOLDERS } from "../private-folders.js";
import { CODE_EXTENSIONS } from "./standard.js";

/** Private folders sit at the repository's top level (VIS-S4). */
const PRIVATE: ReadonlySet<string> = new Set(PRIVATE_FOLDERS);
const TEST_FOLDERS: ReadonlySet<string> = new Set([
  "tests",
  "test",
  "__tests__",
  "Tests",
]);
const TEST_NAME = /(\.(test|spec)\.[^./]+|Tests\.swift)$/;

export function isCodeFile(path: string): boolean {
  const parts = path.split("/");
  if (PRIVATE.has(parts[0] ?? "") || parts.includes("node_modules"))
    return false;
  return CODE_EXTENSIONS.some((extension) => path.endsWith(extension));
}

/**
 * Repository-relative paths of every code file, sorted. Throws when git does
 * not answer: a check that cannot list the files has not passed.
 */
export function listCodeFiles(root: string): string[] {
  const out = execFileSync("git", ["ls-files", "-z", "--cached"], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    // git's own words go into the error it throws, not onto the page.
    stdio: ["ignore", "pipe", "pipe"],
  });
  const files = new Set<string>();
  for (const path of out.split("\0")) {
    if (path === "" || !isCodeFile(path)) continue;
    // Tracked and deleted, a folder, or a link: none is a file to read here.
    const entry = lstatSync(join(root, path), { throwIfNoEntry: false });
    if (entry?.isFile()) files.add(path);
  }
  return [...files].sort();
}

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
