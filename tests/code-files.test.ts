import { rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  countLines,
  isCodeFile,
  isTestFile,
  listCodeFiles,
} from "../src/code/files.js";
import { git, scratch, write } from "./code-scratch.js";

describe("counting lines", () => {
  it("counts as an editor numbers them", () => {
    expect(countLines("")).toBe(0);
    expect(countLines("a\n")).toBe(1);
    expect(countLines("a\nb\n")).toBe(2);
    expect(countLines("a\nb")).toBe(2);
    expect(countLines("\n\n")).toBe(2);
  });
});

describe("which files are code", () => {
  it("goes by extension", () => {
    expect(isCodeFile("src/a.ts")).toBe(true);
    expect(isCodeFile("ios/App/View.swift")).toBe(true);
    expect(isCodeFile("scripts/run.mjs")).toBe(true);
    expect(isCodeFile("README.md")).toBe(false);
    expect(isCodeFile("package.json")).toBe(false);
  });

  it("never names a file in a private folder or in node_modules", () => {
    expect(isCodeFile("evidence/filed/script.py")).toBe(false);
    expect(isCodeFile("knowledge/notes.ts")).toBe(false);
    expect(isCodeFile("packages/ui/node_modules/x/index.js")).toBe(false);
  });

  it("keeps a source folder that only shares a private folder's name", () => {
    expect(isCodeFile("src/audit/log.ts")).toBe(true);
    expect(isCodeFile("src/data/table.ts")).toBe(true);
  });
});

describe("which files are tests", () => {
  it("knows the usual folders and names", () => {
    expect(isTestFile("tests/a.test.ts", [])).toBe(true);
    expect(isTestFile("tests/support/health.ts", [])).toBe(true);
    expect(isTestFile("src/thing.spec.tsx", [])).toBe(true);
    expect(isTestFile("Tests/CoreTests/StoreTests.swift", [])).toBe(true);
    expect(isTestFile("Sources/Core/StoreTests.swift", [])).toBe(true);
    expect(isTestFile("src/contest.ts", [])).toBe(false);
    expect(isTestFile("src/testing/suite.ts", [])).toBe(false);
  });

  it("takes the repository's own prefixes", () => {
    expect(isTestFile("demo/self.ts", [])).toBe(false);
    expect(isTestFile("demo/self.ts", ["demo/"])).toBe(true);
  });
});

describe("listing a repository's code files", () => {
  it("lists what git tracks, a file just added included", () => {
    const root = scratch({
      ".gitignore": "dist/\nnode_modules/\n",
      "src/a.ts": "a\n",
      "notes.md": "n\n",
    });
    write(root, "src/added.ts", "n\n");
    git(root, "add", "src/added.ts");
    write(root, "dist/a.js", "built\n");
    write(root, "node_modules/x/index.js", "dep\n");
    expect(listCodeFiles(root)).toEqual(["src/a.ts", "src/added.ts"]);
  });

  it("leaves out what merely sits in the checkout, untracked", () => {
    const root = scratch({ "src/a.ts": "a\n" });
    write(root, "src/not-added.ts", "n\n");
    write(root, ".worktrees/other/src/copy.ts", "a checkout inside this one\n");
    expect(listCodeFiles(root)).toEqual(["src/a.ts"]);
  });

  it("never lists a private folder's file, tracked or not", () => {
    const root = scratch({
      "src/a.ts": "a\n",
      "evidence/filed.py": "private\n",
    });
    write(root, "data/export.js", "private\n");
    git(root, "add", "-A");
    expect(listCodeFiles(root)).toEqual(["src/a.ts"]);
  });

  it("leaves out a tracked file that is gone and a link", () => {
    const root = scratch({ "src/a.ts": "a\n", "src/gone.ts": "g\n" });
    rmSync(join(root, "src/gone.ts"));
    symlinkSync(join(root, "src/a.ts"), join(root, "src/link.ts"));
    git(root, "add", "src/link.ts");
    expect(listCodeFiles(root)).toEqual(["src/a.ts"]);
  });

  it("throws where git does not answer", () => {
    expect(() => listCodeFiles(join(scratch(), "no-such-folder"))).toThrow();
  });
});
