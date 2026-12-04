/**
 * Which imports point the wrong way between a repository's layers.
 *
 * Imports are read with TypeScript's own scanner, so a string that only
 * looks like an import is never counted and a dynamic `import()` is. Only a
 * relative import is judged: a package or a path alias names no folder here.
 * TypeScript is loaded when a layout is judged and not before, so nothing
 * that serves a domain ever loads it.
 */
import { readFileSync } from "node:fs";
import { join, posix } from "node:path";
import type { LayerRule } from "./standard.js";

const SCANNED = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;

export interface LayerBreach {
  /** `from -> target`, the line a baseline keeps. */
  readonly key: string;
  readonly from: string;
  readonly target: string;
  /** Why it is a breach, in words. */
  readonly why: string;
}

type Scanner = (text: string) => string[];

async function loadScanner(): Promise<Scanner> {
  const loaded = (await import("typescript")) as typeof import("typescript") & {
    default?: typeof import("typescript");
  };
  const ts = loaded.default ?? loaded;
  return (text) =>
    ts.preProcessFile(text, true, true).importedFiles.map((f) => f.fileName);
}

/** The folder directly under the rule's root that holds `path`, if any. */
function folderOf(rule: LayerRule, path: string): string | undefined {
  const inside = posix.relative(rule.root, path);
  if (inside === "" || inside.startsWith("..")) return undefined;
  const parts = inside.split("/");
  // A file directly under the root is in no folder: "" stands for the root.
  return parts.length === 1 ? "" : parts[0];
}

function judge(rule: LayerRule, from: string, to: string): string | undefined {
  if (from === to) return undefined;
  if (rule.sealed.includes(from))
    return `${rule.root}/${from} imports nothing else under ${rule.root}`;
  const depth = (folder: string): number =>
    rule.order.findIndex((layer) => layer.includes(folder));
  const [inner, outer] = [depth(from), depth(to)];
  if (inner === -1 || outer === -1 || outer <= inner) return undefined;
  return `${rule.root}/${from} may not import ${rule.root}/${to}: imports point inward`;
}

/**
 * Every import under the rule's root that points the wrong way, in order.
 * `files` are repository-relative paths with `/` between their parts.
 */
export async function layerBreaches(
  root: string,
  files: readonly string[],
  rule: LayerRule,
): Promise<LayerBreach[]> {
  const scan = await loadScanner();
  const named = new Set([...rule.order.flat(), ...rule.sealed]);
  const found = new Map<string, LayerBreach>();
  for (const from of files) {
    if (!SCANNED.test(from)) continue;
    const folder = folderOf(rule, from);
    if (folder === undefined || folder === "") continue;
    const text = readFileSync(join(root, from), "utf8");
    for (const specifier of scan(text)) {
      if (!specifier.startsWith(".")) continue;
      const target = posix
        .normalize(posix.join(posix.dirname(from), specifier))
        .replace(SCANNED, "");
      let targetFolder = folderOf(rule, target);
      if (targetFolder === undefined) continue;
      // `../mcp` names the folder itself (its index), not a file beside it.
      if (targetFolder === "" && named.has(posix.basename(target)))
        targetFolder = posix.basename(target);
      const why = judge(rule, folder, targetFolder);
      if (why === undefined) continue;
      const key = `${from} -> ${target}`;
      found.set(key, { key, from, target, why });
    }
  }
  return [...found.values()].sort((a, b) =>
    a.key < b.key ? -1 : a.key > b.key ? 1 : 0,
  );
}
