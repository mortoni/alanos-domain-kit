/** A scratch repository for the code standard's tests: real git, real files. */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

export const git = (root: string, ...args: string[]): string =>
  execFileSync("git", args, { cwd: root, encoding: "utf8" });

/** `n` lines of code, each ending in a newline. */
export const lines = (n: number): string => "export const a = 1;\n".repeat(n);

export function write(root: string, path: string, text: string): void {
  const file = join(root, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text, "utf8");
}

/** A repository holding `files`, all committed. */
export function scratch(files: Record<string, string> = {}): string {
  const root = mkdtempSync(join(tmpdir(), "kit-code-"));
  git(root, "init", "--initial-branch=main");
  git(root, "config", "user.email", "owner@example.test");
  git(root, "config", "user.name", "The Owner");
  write(root, "README.md", "seed\n");
  for (const [path, text] of Object.entries(files)) write(root, path, text);
  git(root, "add", "-A");
  git(root, "commit", "-m", "seed");
  return root;
}

export function baselineOf(root: string, baseline: unknown): void {
  write(root, "code-baseline.json", `${JSON.stringify(baseline, null, 2)}\n`);
}
