import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runCodeCommand } from "../src/code/command.js";
import { checkRepository } from "../src/code/repository.js";
import { baselineOf, git, lines, scratch, write } from "./code-scratch.js";

const BASELINE = "code-baseline.json";
const held = (root: string): Record<string, unknown> =>
  JSON.parse(readFileSync(join(root, BASELINE), "utf8")) as Record<
    string,
    unknown
  >;
const run = (root: string, ...args: string[]) =>
  runCodeCommand(["--baseline", BASELINE, ...args], root);
const commit = (root: string): void => {
  git(root, "add", "-A");
  git(root, "commit", "-m", "next");
};

describe("a baseline deleted after adoption", () => {
  it("is brought back, never adopted again", async () => {
    const root = scratch({ "src/a.ts": lines(10) });
    await run(root, "--adopt");
    commit(root);
    write(root, "src/new.ts", lines(2000));
    git(root, "add", "-A");
    rmSync(join(root, BASELINE));

    const check = await run(root);
    expect(check.code).toBe(1);
    expect(check.err[0]).toContain("git has held one");
    expect(check.err[0]).toContain("git checkout HEAD -- code-baseline.json");
    expect(check.err[0]).not.toContain("--adopt");

    const again = await run(root, "--adopt");
    expect(again.code).toBe(1);
    expect(again.err[0]).toContain("it adopts once");
    expect(existsSync(join(root, BASELINE))).toBe(false);
  });

  it("is refused even once the deletion is committed", async () => {
    const root = scratch({ "src/a.ts": lines(10) });
    await run(root, "--adopt");
    commit(root);
    rmSync(join(root, BASELINE));
    commit(root);
    expect((await run(root, "--adopt")).code).toBe(1);
    expect(existsSync(join(root, BASELINE))).toBe(false);
  });
});

describe("a baseline edited by hand", () => {
  const adopted = async (): Promise<string> => {
    const root = scratch({
      "src/big.ts": lines(900),
      "src/application/use.ts": 'import "../mcp/tools.js";\n',
      "src/mcp/tools.ts": "export const tools = [];\n",
    });
    await run(root, "--adopt", "--layout", "domain");
    commit(root);
    return root;
  };
  const edit = (
    root: string,
    change: (baseline: Record<string, unknown>) => void,
  ): void => {
    const baseline = held(root);
    change(baseline);
    baselineOf(root, baseline);
  };

  it("fails on a number raised to fit a file that grew", async () => {
    const root = await adopted();
    write(root, "src/big.ts", lines(950));
    edit(root, (b) => {
      b["over"] = { "src/big.ts": 950 };
    });
    const outcome = await run(root);
    expect(outcome.code).toBe(1);
    expect(outcome.err[0]).toContain("src/big.ts was raised from 900 to 950");
    expect(outcome.err[0]).toContain("only shrinks");
  });

  it("fails on an entry typed in for a new file", async () => {
    const root = await adopted();
    write(root, "src/new.ts", lines(1000));
    git(root, "add", "-A");
    edit(root, (b) => {
      b["over"] = { "src/big.ts": 900, "src/new.ts": 1000 };
    });
    const outcome = await run(root);
    expect(outcome.code).toBe(1);
    expect(outcome.err[0]).toContain("src/new.ts was added");
  });

  it("fails on a layout taken out, which would stop layers being judged", async () => {
    const root = await adopted();
    edit(root, (b) => {
      delete b["layout"];
      b["layerBreaches"] = [];
    });
    const outcome = await run(root);
    expect(outcome.code).toBe(1);
    expect(outcome.err[0]).toContain('its layout was "domain" and is now gone');
  });

  it("fails on an outward import typed in", async () => {
    const root = await adopted();
    write(root, "src/application/more.ts", 'import "../mcp/tools.js";\n');
    git(root, "add", "-A");
    edit(root, (b) => {
      (b["layerBreaches"] as string[]).push(
        "src/application/more.ts -> src/mcp/tools",
      );
    });
    const outcome = await run(root);
    expect(outcome.code).toBe(1);
    expect(outcome.err[0]).toContain(
      "src/application/more.ts -> src/mcp/tools was added",
    );
  });

  it("lets an entry move with its file", async () => {
    const root = await adopted();
    git(root, "mv", "src/big.ts", "src/large.ts");
    const moved = await run(root);
    expect(moved.code).toBe(1);
    expect(moved.err.join("\n")).toContain("If the file only moved");
    edit(root, (b) => {
      b["over"] = { "src/large.ts": 900 };
    });
    expect((await run(root)).code).toBe(0);
  });

  it("lets a file be named as data, with its reason", async () => {
    const root = await adopted();
    edit(root, (b) => {
      b["over"] = {};
      b["data"] = { "src/big.ts": "a published table, word for word" };
    });
    const outcome = await run(root);
    expect(outcome.code).toBe(0);
    expect(outcome.out[0]).toContain("1 file named as data");
  });
});

describe("lowering a domain's baseline", () => {
  it("keeps the layout and drops an import that was put right", async () => {
    const root = scratch({
      "src/application/use.ts": 'import "../mcp/tools.js";\n',
      "src/mcp/tools.ts": "export const tools = [];\n",
    });
    await run(root, "--adopt", "--layout", "domain");
    write(root, "src/application/use.ts", "export const use = 1;\n");
    expect((await run(root)).code).toBe(1);
    const lowered = await run(root, "--lower");
    expect(lowered.code).toBe(0);
    expect(held(root)).toMatchObject({ layout: "domain", layerBreaches: [] });
    expect(lowered.out[0]).toContain('layers judged as "domain"');
  });

  it("says so when no layout is named", async () => {
    const root = scratch({ "src/a.ts": lines(10) });
    expect((await run(root, "--adopt")).out[0]).toContain("layers not judged");
  });
});

describe("a layout that cannot be judged", () => {
  it("does not pass when the import scanner cannot be loaded", async () => {
    const root = scratch({ "src/domain/a.ts": "export const a = 1;\n" });
    baselineOf(root, { layout: "domain" });
    await expect(
      checkRepository({
        root,
        baseline: BASELINE,
        scanner: () => Promise.reject(new Error("TypeScript is not installed")),
      }),
    ).rejects.toThrow("TypeScript is not installed");
  });
});
