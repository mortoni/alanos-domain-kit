import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * The MCP server package and zod are optional peers: only the main entry,
 * which serves a domain, loads them, and every domain lists both itself. A
 * repository that only checks its code (`@alanos/domain-kit/code`) or runs
 * the conformance suites (`@alanos/domain-kit/testing`) installs neither.
 * That holds only while nothing those two entries reach imports either, so
 * this test walks their imports.
 */
const root = join(import.meta.dirname, "..");
const OPTIONAL = ["@modelcontextprotocol/server", "zod"];

/** The package a bare specifier names: `zod/v4` is `zod`, `@scope/pkg/sub` is `@scope/pkg`. */
function packageOf(specifier: string): string {
  return specifier.startsWith("@")
    ? specifier.split("/").slice(0, 2).join("/")
    : specifier.split("/")[0]!;
}

/**
 * Every module a file loads, read with TypeScript's parser: static imports
 * and re-exports, `import x = require()`, and calls of `import()` or
 * `require()` with a string, and any other string that names an optional
 * peer. Type-only imports are erased and left out.
 */
function specifiers(file: string): string[] {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    // Any other way of loading one (createRequire, a loader of its own) still has to spell its name.
    if (
      ts.isStringLiteralLike(node) &&
      !ts.isImportDeclaration(node.parent) &&
      !ts.isExportDeclaration(node.parent) &&
      OPTIONAL.some((name) => packageOf(node.text) === name)
    )
      found.push(node.text);
    if (
      ts.isImportDeclaration(node) &&
      !node.importClause?.isTypeOnly &&
      ts.isStringLiteral(node.moduleSpecifier)
    )
      found.push(node.moduleSpecifier.text);
    else if (
      ts.isExportDeclaration(node) &&
      !node.isTypeOnly &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    )
      found.push(node.moduleSpecifier.text);
    else if (
      ts.isImportEqualsDeclaration(node) &&
      !node.isTypeOnly &&
      ts.isExternalModuleReference(node.moduleReference) &&
      ts.isStringLiteral(node.moduleReference.expression)
    )
      found.push(node.moduleReference.expression.text);
    else if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) &&
          node.expression.text === "require")) &&
      node.arguments[0] &&
      ts.isStringLiteralLike(node.arguments[0])
    )
      found.push(node.arguments[0].text);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/** The kit's own files an entry reaches, and the packages they import. */
function reach(entry: string): { files: string[]; packages: Set<string> } {
  const seen = new Set<string>();
  const packages = new Set<string>();
  const todo = [join(root, entry)];
  while (todo.length) {
    const file = todo.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const s of specifiers(file)) {
      if (s.startsWith("."))
        todo.push(resolve(dirname(file), s.replace(/\.js$/, ".ts")));
      else packages.add(packageOf(s));
    }
  }
  return { files: [...seen], packages };
}

describe("the optional peers", () => {
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
    peerDependencies: Record<string, string>;
    peerDependenciesMeta: Record<string, { optional?: boolean }>;
  };

  it("are peers, marked optional", () => {
    for (const name of OPTIONAL) {
      expect(pkg.peerDependencies[name], name).toBeDefined();
      expect(pkg.peerDependenciesMeta[name]?.optional, name).toBe(true);
    }
  });

  for (const entry of ["src/code/index.ts", "src/testing/index.ts"]) {
    it(`are never reached from ${entry}`, () => {
      const { files, packages } = reach(entry);
      expect(files.length).toBeGreaterThan(1);
      expect(OPTIONAL.filter((name) => packages.has(name))).toEqual([]);
    });
  }

  it("are reached from the main entry, which needs them", () => {
    const { packages } = reach("src/index.ts");
    expect(OPTIONAL.filter((name) => packages.has(name))).toEqual(OPTIONAL);
  });
});
