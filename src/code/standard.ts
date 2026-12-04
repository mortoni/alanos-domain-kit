/**
 * The federation's code standard, as the numbers and names a check needs
 * (Alan OS `docs/02-standards/code.md`, version 1.0).
 *
 * Federation code is read by agents, and each one starts cold. The rule is
 * one responsibility per file; the ceilings are a tripwire for it, not the
 * rule. They are the federation's and not a domain's, as the compiler base
 * and the private list are (CONSTITUTION.md, rule 1): a repository hands the
 * check its own baseline and never its own ceiling.
 */

/** Lines a file may hold before the check asks for it to be split. */
export interface Ceilings {
  readonly source: number;
  readonly test: number;
}

export const CODE_STANDARD = {
  version: "1.0",
  ceilings: { source: 800, test: 1200 } satisfies Ceilings,
} as const;

/** What counts as a code file. Everything else is never opened. */
export const CODE_EXTENSIONS = [
  ".ts",
  ".tsx",
  ".mts",
  ".cts",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".swift",
  ".py",
  ".astro",
] as const;

/**
 * Which way imports may point between the folders directly under `root`.
 *
 * `order` lists them from the innermost out: a file may import its own folder
 * and any folder listed before it, never one listed after. A `sealed` folder
 * imports nothing else under `root` at all. A folder named in neither is not
 * judged.
 */
export interface LayerRule {
  readonly root: string;
  readonly order: readonly (readonly string[])[];
  readonly sealed: readonly string[];
}

/** The layout the kit's own template creates: interface, application, domain. */
export const DOMAIN_LAYERS: LayerRule = {
  root: "src",
  order: [["domain"], ["application"], ["mcp", "cli", "presentation"]],
  sealed: ["domain"],
};

/** The layouts a baseline file may name. */
export const LAYOUTS: Readonly<Record<string, LayerRule>> = {
  domain: DOMAIN_LAYERS,
};

/** One thing the check found wrong, in words an agent can act on. */
export interface CodeFault {
  readonly rule: "size" | "layers" | "data" | "baseline";
  readonly path: string;
  readonly message: string;
}

export const STANDARD_DOC = "Alan OS docs/02-standards/code.md";
