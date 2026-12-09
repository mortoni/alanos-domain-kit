import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MCP_TOOLS } from "../src/mcp/tools.js";

const TOOLS = join(import.meta.dirname, "..", "src", "mcp", "tools");
const fileOf = (name: string): string => `${name.replaceAll("_", "-")}.ts`;

/** One responsibility per file (AlanOS/docs/02-standards/code.md): each tool is a file of its own. */
describe("the tools, one per file", () => {
  it("keeps each tool in a file named after it, holding that tool and nothing else", async () => {
    const files = new Set(readdirSync(TOOLS));
    for (const tool of MCP_TOOLS) {
      expect(files.has(fileOf(tool.name)), fileOf(tool.name)).toBe(true);
      const module = (await import(join(TOOLS, fileOf(tool.name)))) as Record<string, unknown>;
      const exported = Object.values(module);
      expect(exported, fileOf(tool.name)).toHaveLength(1);
      expect(exported[0], fileOf(tool.name)).toBe(tool);
    }
  });

  it("holds nothing in src/mcp/tools/ but the listed tools and what they share", () => {
    const files = readdirSync(TOOLS).filter((file) => file.endsWith(".ts") && file !== "shared.ts");
    expect(files.sort()).toEqual(MCP_TOOLS.map((tool) => fileOf(tool.name)).sort());
  });
});
