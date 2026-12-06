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

/**
 * The modules a file names, from its text. `fileName` tells TypeScript how
 * to parse it (a `.tsx` file as TSX); a scanner may ignore it.
 */
export type Scanner = (text: string, fileName?: string) => string[];

/** TypeScript's own scanner, from the repository's `typescript`. */
export async function loadScanner(): Promise<Scanner> {
  let loaded: typeof import("typescript") & {
    default?: typeof import("typescript");
  };
  try {
    loaded = await import("typescript");
  } catch {
    throw new Error(
      "The layer rule reads imports with TypeScript, which is not installed here. Add `typescript` as a dev dependency of this repository.",
    );
  }
  const ts = loaded.default ?? loaded;
  return (text, fileName = "file.ts") => {
    const named = new Set(
      ts.preProcessFile(text, true, true).importedFiles.map((f) => f.fileName),
    );
    // preProcessFile misses `export * as n from "..."` and `export type * as`:
    // every `export ... from` is read again from the parsed file, inside a
    // `declare module` block too. Only a file that says both words is parsed.
    if (!text.includes("export") || !text.includes("from")) return [...named];
    const read = (statements: readonly import("typescript").Statement[]) => {
      for (const statement of statements) {
        if (
          ts.isExportDeclaration(statement) &&
          statement.moduleSpecifier !== undefined &&
          ts.isStringLiteral(statement.moduleSpecifier)
        )
          named.add(statement.moduleSpecifier.text);
        else if (
          ts.isModuleDeclaration(statement) &&
          statement.body !== undefined &&
          ts.isModuleBlock(statement.body)
        )
          read(statement.body.statements);
      }
    };
    read(
      ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, false)
        .statements,
    );
    return [...named];
  };
}

/** The folder directly under the rule's root that holds `path`, if any. */
function folderOf(rule: LayerRule, path: string): string | undefined {
  const inside = posix.relative(rule.root, path);
  if (inside.startsWith("..")) return undefined;
  // The root itself (an import of `..`) is its index file: in no folder.
  if (inside === "") return "";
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
  load: () => Promise<Scanner> = loadScanner,
): Promise<LayerBreach[]> {
  const scan = await load();
  const named = new Set([...rule.order.flat(), ...rule.sealed]);
  const modules = new Set(files.map((file) => file.replace(SCANNED, "")));
  const found = new Map<string, LayerBreach>();
  for (const from of files) {
    if (!SCANNED.test(from)) continue;
    const folder = folderOf(rule, from);
    if (folder === undefined || folder === "") continue;
    const text = readFileSync(join(root, from), "utf8");
    for (const specifier of scan(text, from)) {
      if (!specifier.startsWith(".")) continue;
      const target = posix
        .normalize(posix.join(posix.dirname(from), specifier))
        .replace(SCANNED, "");
      let targetFolder = folderOf(rule, target);
      if (targetFolder === undefined) continue;
      // `../mcp` names the folder itself (its index), unless a file beside
      // the folders is called that (`src/mcp.ts`).
      if (
        targetFolder === "" &&
        named.has(posix.basename(target)) &&
        !modules.has(target)
      )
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
