import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runCodeCommand } from "../src/code/command.js";
import { renamedSinceCommit } from "../src/code/history.js";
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

describe("new debt dressed as a move", () => {
  it("fails when a held file shrinks and a new one is typed in its place", async () => {
    const root = scratch({ "src/a.ts": lines(2000) });
    await run(root, "--adopt");
    commit(root);
    write(root, "src/a.ts", lines(700));
    write(root, "src/b.ts", lines(1500));
    git(root, "add", "-A");
    baselineOf(root, { over: { "src/b.ts": 1500 } });
    const outcome = await run(root);
    expect(outcome.code).toBe(1);
    expect(outcome.err[0]).toContain("src/b.ts was added");
  });

  it("fails when an import is put right and another typed in its place", async () => {
    const root = scratch({
      "src/application/a.ts": 'import "../mcp/x.js";\n',
      "src/application/b.ts": "export const b = 1;\n",
      "src/mcp/x.ts": "export const x = 1;\n",
      "src/cli/y.ts": "export const y = 1;\n",
    });
    await run(root, "--adopt", "--layout", "domain");
    commit(root);
    write(root, "src/application/a.ts", "export const a = 1;\n");
    write(root, "src/application/b.ts", 'import "../cli/y.js";\n');
    const baseline = held(root);
    baseline["layerBreaches"] = ["src/application/b.ts -> src/cli/y"];
    baselineOf(root, baseline);
    const outcome = await run(root);
    expect(outcome.code).toBe(1);
    expect(outcome.err[0]).toContain(
      "the import src/application/b.ts -> src/cli/y was added",
    );
  });

  it("fails when a file is deleted and an unlike one takes its entry", async () => {
    const root = scratch({ "src/a.ts": lines(900) });
    await run(root, "--adopt");
    commit(root);
    git(root, "rm", "-q", "src/a.ts");
    write(
      root,
      "src/b.ts",
      "export const other = 2; // nothing like it\n".repeat(900),
    );
    git(root, "add", "-A");
    baselineOf(root, { over: { "src/b.ts": 900 } });
    const outcome = await run(root);
    expect(outcome.code).toBe(1);
    expect(outcome.err[0]).toContain("src/b.ts was added");
  });
});

describe("where the baseline lives", () => {
  it("is remembered when the repository's root is a folder inside git's", async () => {
    const top = scratch({ "pkg/src/big.ts": lines(900) });
    const root = join(top, "pkg");
    await run(root, "--adopt");
    commit(top);
    write(root, "src/big.ts", lines(950));
    baselineOf(root, { over: { "src/big.ts": 950 } });
    const outcome = await run(root);
    expect(outcome.code).toBe(1);
    expect(outcome.err[0]).toContain("src/big.ts was raised from 900 to 950");
  });

  it("is not confused by another baseline at git's top folder", async () => {
    const top = scratch({
      "src/top.ts": lines(900),
      "pkg/src/big.ts": lines(900),
    });
    await run(top, "--adopt");
    await run(join(top, "pkg"), "--adopt");
    commit(top);
    expect((await run(join(top, "pkg"))).code).toBe(0);
  });

  it("is refused outside the repository, where git would not remember it", async () => {
    const root = scratch({ "src/a.ts": lines(900) });
    const outside = join(scratch(), "elsewhere.json");
    for (const args of [["--adopt"], [], ["--lower"]]) {
      const outcome = await runCodeCommand(
        ["--baseline", outside, ...args],
        root,
      );
      expect(outcome.code).toBe(1);
      expect(outcome.err[0]).toContain("must be inside the repository");
    }
    expect(existsSync(outside)).toBe(false);
  });
});

describe("a baseline git is told to ignore", () => {
  it("is refused, because git would never remember it", async () => {
    const root = scratch({
      ".gitignore": "code-baseline.json\n",
      "src/a.ts": lines(900),
    });
    const adopt = await run(root, "--adopt");
    expect(adopt.code).toBe(1);
    expect(adopt.err[0]).toContain("Take it out of .gitignore");
    expect(existsSync(join(root, BASELINE))).toBe(false);
    baselineOf(root, { over: { "src/a.ts": 900 } });
    expect((await run(root)).code).toBe(1);
  });
});

describe("a file renamed and rewritten in one change", () => {
  it("is told the way through: the rename first, by itself", async () => {
    const root = scratch({ "src/a.ts": lines(900) });
    await run(root, "--adopt");
    commit(root);
    git(root, "rm", "-q", "src/a.ts");
    write(
      root,
      "src/b.ts",
      "export const rewritten = 2; // all new\n".repeat(900),
    );
    git(root, "add", "-A");
    baselineOf(root, { over: { "src/b.ts": 900 } });
    const outcome = await run(root);
    expect(outcome.code).toBe(1);
    expect(outcome.err[0]).toContain("commit the rename by itself first");
  });
});

describe("renames, as the check asks git for them", () => {
  it("sees a rename in the code and never looks inside a private folder", () => {
    const root = scratch({
      "src/a.ts": lines(50),
      "evidence/one.md": "kept\n".repeat(50),
      "Knowledge/two.md": "kept\n".repeat(50),
    });
    git(root, "mv", "src/a.ts", "src/b.ts");
    git(root, "mv", "evidence/one.md", "evidence/renamed.md");
    git(root, "mv", "Knowledge/two.md", "Knowledge/renamed.md");
    expect([...renamedSinceCommit(root)]).toEqual([["src/b.ts", "src/a.ts"]]);
  });

  it("is nothing where there is no commit yet", () => {
    const root = join(scratch(), "fresh");
    write(root, "src/a.ts", lines(5));
    git(root, "init", "--initial-branch=main");
    expect(renamedSinceCommit(root).size).toBe(0);
  });
});

describe("a last commit whose baseline cannot be read", () => {
  it("is passed over for the commit before it, so the memory holds", async () => {
    const root = scratch({ "src/big.ts": lines(900) });
    await run(root, "--adopt");
    commit(root);
    write(root, BASELINE, '{ "ceiling": 5000 }\n');
    commit(root);
    write(root, "src/big.ts", lines(950));
    baselineOf(root, { over: { "src/big.ts": 950 } });
    const outcome = await run(root);
    expect(outcome.code).toBe(1);
    expect(outcome.err[0]).toContain("src/big.ts was raised from 900 to 950");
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
