import { describe, expect, it } from "vitest";
import { EMPTY_BASELINE } from "../src/code/baseline.js";
import { checkCodeShape } from "../src/code/check.js";
import { listCodeFiles } from "../src/code/files.js";
import { layerBreaches } from "../src/code/layers.js";
import { DOMAIN_LAYERS } from "../src/code/standard.js";
import { scratch } from "./code-scratch.js";

async function breaches(files: Record<string, string>): Promise<string[]> {
  const root = scratch(files);
  const found = await layerBreaches(root, listCodeFiles(root), DOMAIN_LAYERS);
  return found.map((breach) => breach.key);
}

describe("imports that point inward", () => {
  it("lets each layer import its own folder and the ones inside it", async () => {
    expect(
      await breaches({
        "src/domain/a.ts": 'import { b } from "./b.js";\n',
        "src/domain/b.ts": "export const b = 1;\n",
        "src/application/use.ts": 'import { b } from "../domain/b.js";\n',
        "src/mcp/tools.ts":
          'import { use } from "../application/use.js";\nimport { b } from "../domain/b.js";\n',
        "src/cli/main.ts": 'import "../application/use.js";\n',
      }),
    ).toEqual([]);
  });

  it("lets a folder the layout does not name import and be imported", async () => {
    expect(
      await breaches({
        "src/application/use.ts":
          'import { db } from "../infrastructure/db.js";\n',
        "src/infrastructure/db.ts": 'import { b } from "../domain/b.js";\n',
        "src/domain/b.ts": "export const b = 1;\n",
      }),
    ).toEqual([]);
  });

  it("takes a file beside the folders for a file, whatever it is called", async () => {
    expect(
      await breaches({
        "src/application/use.ts": 'import { helper } from "../mcp.js";\n',
        "src/mcp.ts": "export const helper = 1;\n",
      }),
    ).toEqual([]);
  });

  it("reads only the languages TypeScript scans", async () => {
    expect(
      await breaches({
        "src/domain/tool.py": 'import x from "../mcp/tools.js"\n',
        "src/domain/View.swift": 'import x from "../mcp/tools.js"\n',
      }),
    ).toEqual([]);
  });

  it("never judges a package, a path alias or a file outside the root", async () => {
    expect(
      await breaches({
        "src/domain/a.ts":
          'import { z } from "zod";\nimport x from "@/mcp/tools";\nimport p from "../../package.json";\n',
      }),
    ).toEqual([]);
  });
});

describe("imports that point outward", () => {
  it("finds the application importing an interface", async () => {
    expect(
      await breaches({
        "src/application/use.ts": 'import { tools } from "../mcp/tools.js";\n',
        "src/mcp/tools.ts": "export const tools = [];\n",
      }),
    ).toEqual(["src/application/use.ts -> src/mcp/tools"]);
  });

  it("finds the domain importing anything else under the root", async () => {
    expect(
      await breaches({
        "src/domain/a.ts":
          'import { use } from "../application/use.js";\nimport { db } from "../infrastructure/db.js";\nimport { main } from "../index.js";\n',
      }),
    ).toEqual([
      "src/domain/a.ts -> src/application/use",
      "src/domain/a.ts -> src/index",
      "src/domain/a.ts -> src/infrastructure/db",
    ]);
  });

  it("knows a folder imported by its own name, through its index", async () => {
    expect(
      await breaches({
        "src/application/use.ts": 'import { tools } from "../mcp";\n',
        "src/domain/a.ts": 'import { use } from "../application";\n',
      }),
    ).toEqual([
      "src/application/use.ts -> src/mcp",
      "src/domain/a.ts -> src/application",
    ]);
  });

  it("finds the domain importing the root's own index", async () => {
    expect(
      await breaches({ "src/domain/a.ts": 'import { main } from "..";\n' }),
    ).toEqual(["src/domain/a.ts -> src"]);
  });

  it("counts a type import, a re-export, a dynamic import and a require", async () => {
    expect(
      await breaches({
        "src/domain/a.ts": 'import type { T } from "../mcp/types.js";\n',
        "src/domain/b.ts": 'export * from "../mcp/tools.js";\n',
        "src/domain/c.ts":
          'export const load = () => import("../mcp/late.js");\n',
        "src/domain/d.cjs": 'const old = require("../mcp/old.cjs");\n',
      }),
    ).toEqual([
      "src/domain/a.ts -> src/mcp/types",
      "src/domain/b.ts -> src/mcp/tools",
      "src/domain/c.ts -> src/mcp/late",
      "src/domain/d.cjs -> src/mcp/old",
    ]);
  });

  it("counts a namespace re-export, which TypeScript's preProcessFile misses", async () => {
    expect(
      await breaches({
        "src/domain/a.ts": 'export * as tools from "../mcp/tools.js";\n',
        "src/domain/b.ts": 'export type * as T from "../mcp/types.js";\n',
        "src/domain/c.tsx":
          'export * as view from "../presentation/view.js";\nexport const C = () => <div />;\n',
        "src/application/d.ts":
          'export { tools } from "../mcp/tools.js";\nexport * as same from "./same.js";\n',
        "src/domain/e.d.ts":
          'declare module "outer" {\n  export * as n from "../mcp/ambient.js";\n}\n',
      }),
    ).toEqual([
      "src/application/d.ts -> src/mcp/tools",
      "src/domain/a.ts -> src/mcp/tools",
      "src/domain/b.ts -> src/mcp/types",
      "src/domain/c.tsx -> src/presentation/view",
      "src/domain/e.d.ts -> src/mcp/ambient",
    ]);
  });

  it("is not fooled by words that only look like an import", async () => {
    expect(
      await breaches({
        "src/domain/a.ts":
          '// import { x } from "../mcp/tools.js";\nexport const text = `import { x } from "../mcp/tools.js";`;\nexport const why = "see ../mcp/tools.js";\n',
      }),
    ).toEqual([]);
  });
});

describe("layers in the check", () => {
  const files = {
    "src/application/use.ts": 'import { tools } from "../mcp/tools.js";\n',
    "src/mcp/tools.ts": "export const tools = [];\n",
  };
  const key = "src/application/use.ts -> src/mcp/tools";

  async function judge(
    of: Record<string, string>,
    baseline: Partial<typeof EMPTY_BASELINE>,
  ): Promise<string[]> {
    const root = scratch(of);
    const shape = await checkCodeShape({
      root,
      files: listCodeFiles(root),
      baseline: { ...EMPTY_BASELINE, ...baseline },
    });
    return shape.faults.map((fault) => fault.message);
  }

  it("is not judged where the baseline names no layout", async () => {
    expect(await judge(files, {})).toEqual([]);
  });

  it("fails on a new breach and says which way imports point", async () => {
    const said = await judge(files, { layout: "domain" });
    expect(said).toHaveLength(1);
    expect(said[0]).toContain("src/application/use.ts: imports src/mcp/tools");
    expect(said[0]).toContain("src/application may not import src/mcp");
  });

  it("passes a breach the baseline holds", async () => {
    expect(
      await judge(files, { layout: "domain", layerBreaches: [key] }),
    ).toEqual([]);
  });

  it("fails on a held breach that is gone", async () => {
    const said = await judge(
      { "src/mcp/tools.ts": "export const tools = [];\n" },
      { layout: "domain", layerBreaches: [key] },
    );
    expect(said).toHaveLength(1);
    expect(said[0]).toContain("it is gone");
  });
});
