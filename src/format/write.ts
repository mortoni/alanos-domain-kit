/**
 * One formatted writer: what the kit writes into a domain is what that
 * repository's own `pnpm format` would leave, so a write made by an owner's
 * act or an automated run never breaks the repository's `format:check`.
 *
 * The repository root arrives as a parameter. Prettier reads its config from
 * there as its own CLI would (`.prettierrc` and the rest), and the files the
 * root's `.prettierignore` or `.gitignore` names are written as given. So is
 * a file Prettier has no parser for (an audit `.jsonl`), and so is every
 * file when Prettier is not installed: formatting never fails a write and
 * never reshapes a file the repository keeps byte-exact.
 */
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join } from "node:path";

type Prettier = typeof import("prettier");

let prettier: Promise<Prettier | undefined> | undefined;

// Dynamic, and optional: a consumer without prettier gets the text as given.
function loadPrettier(): Promise<Prettier | undefined> {
  prettier ??= import("prettier").then(
    (module) => module,
    () => undefined,
  );
  return prettier;
}

/**
 * The text as the repository's Prettier would write it at `path` (relative
 * to the root, or absolute), or the text unchanged where Prettier does not
 * format that file.
 */
export async function formatFor(
  repositoryRoot: string,
  path: string,
  text: string,
): Promise<string> {
  const p = await loadPrettier();
  if (p === undefined) return text;
  const file = isAbsolute(path) ? path : join(repositoryRoot, path);
  const ignorePath = [".gitignore", ".prettierignore"]
    .map((name) => join(repositoryRoot, name))
    .filter((ignore) => existsSync(ignore));
  const info = await p.getFileInfo(file, { ignorePath });
  if (info.ignored || info.inferredParser === null) return text;
  try {
    return await p.format(text, {
      ...(await p.resolveConfig(file)),
      filepath: file,
    });
  } catch {
    return text;
  }
}

/** Write `text` at `path`, formatted as `formatFor` says, creating its folder. */
export async function writeFormatted(
  repositoryRoot: string,
  path: string,
  text: string,
): Promise<string> {
  const file = isAbsolute(path) ? path : join(repositoryRoot, path);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, await formatFor(repositoryRoot, file, text), "utf8");
  return file;
}
