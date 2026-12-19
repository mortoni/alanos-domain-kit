import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * The steering conformance suite (Alan OS steering standard, rule 1).
 *
 * How to write for the owner comes from his reviewed preferences, which a
 * domain's prompt gets from `ownerPreferences`, and from nowhere else. This
 * suite fails when a source file restates one of those writing rules. Call it
 * from one test file once the domain's prompts take the block:
 *
 *     steeringConformance({ root: new URL("..", import.meta.url) });
 *
 * What code holds is not a restatement: a function that takes em dashes out
 * says so in its own words, which these patterns do not match. A line that
 * must stay names its file in `allowed`, with why.
 */
export const RESTATED_RULES: readonly RegExp[] = [
  /\bwrite for the owner\b/i,
  /\bno em[- ]dash(?:es)?\b/i,
  /\bnever (?:use )?an? em[- ]dash\b/i,
  /\bdo not use em[- ]dashes\b/i,
  /\bplain (?:words|english|language),? (?:and )?short sentences\b/i,
];

const CODE = /\.(?:ts|tsx|mts|cts|js|mjs|cjs)$/;

function sources(dir: string): string[] {
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return [];
  }
  return names.flatMap((name) => {
    if (name === "node_modules") return [];
    const path = join(dir, name);
    const stat = statSync(path, { throwIfNoEntry: false });
    if (!stat) return [];
    if (stat.isDirectory()) return sources(path);
    return CODE.test(name) ? [path] : [];
  });
}

/** Each line under `dirs` that restates a writing rule, as `path:line`. */
export function restatedRules(
  root: string,
  dirs: readonly string[] = ["src"],
  allowed: Readonly<Record<string, string>> = {},
): string[] {
  const found: string[] = [];
  for (const dir of dirs) {
    for (const file of sources(join(root, dir))) {
      const name = relative(root, file);
      if (name in allowed) continue;
      readFileSync(file, "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (RESTATED_RULES.some((rule) => rule.test(line)))
            found.push(`${name}:${i + 1}`);
        });
    }
  }
  return found;
}

export function steeringConformance(options: {
  root: string | URL;
  /** The folders to read, from the root. Default: `src`. */
  dirs?: readonly string[];
  /** A file that may keep a rule's words, by its path from the root, with why. */
  allowed?: Readonly<Record<string, string>>;
}): void {
  const root =
    options.root instanceof URL ? fileURLToPath(options.root) : options.root;

  describe("the steering standard", () => {
    it("restates none of the owner's writing rules: prompts take them from ownerPreferences", () => {
      expect(restatedRules(root, options.dirs, options.allowed)).toEqual([]);
    });
  });
}
