import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runCodeCommand } from "../src/code/command.js";
import { checkRepository } from "../src/code/repository.js";
import {
  createDomain,
  type DomainCharterInput,
} from "../src/create/create-domain.js";
import { baselineOf, git, lines, scratch, write } from "./code-scratch.js";

const BASELINE = "code-baseline.json";
const held = (root: string): unknown =>
  JSON.parse(readFileSync(join(root, BASELINE), "utf8"));
const run = (root: string, ...args: string[]) =>
  runCodeCommand(["--baseline", BASELINE, ...args], root);

describe("a repository with no baseline", () => {
  it("fails and says how to adopt", async () => {
    const result = await checkRepository({
      root: scratch(),
      baseline: BASELINE,
    });
    expect(result.faults).toHaveLength(1);
    expect(result.faults[0]?.message).toContain(
      "pnpm exec alanos-check-code --baseline code-baseline.json --adopt",
    );
    expect(result.faults[0]?.message).toContain("--layout domain");
  });
});

describe("adopting", () => {
  it("writes down what the repository owes, and then passes", async () => {
    const root = scratch({
      "src/big.ts": lines(900),
      "src/small.ts": lines(10),
      "tests/long.test.ts": lines(1000),
      "tests/huge.test.ts": lines(1300),
      "src/application/use.ts": 'import "../mcp/tools.js";\n',
      "src/mcp/tools.ts": "export const tools = [];\n",
    });
    const adopted = await run(root, "--adopt", "--layout", "domain");
    expect(adopted.code).toBe(0);
    expect(held(root)).toEqual({
      layout: "domain",
      tests: [],
      over: { "src/big.ts": 900, "tests/huge.test.ts": 1300 },
      data: {},
      layerBreaches: ["src/application/use.ts -> src/mcp/tools"],
    });
    expect(adopted.out[0]).toContain(
      "2 files over the ceiling in the baseline",
    );
    expect((await run(root)).code).toBe(0);
  });

  it("is refused a second time, so it can never take new debt in", async () => {
    const root = scratch({ "src/a.ts": lines(10) });
    expect((await run(root, "--adopt")).code).toBe(0);
    write(root, "src/new.ts", lines(900));
    git(root, "add", "-A");
    const again = await run(root, "--adopt");
    expect(again.code).toBe(1);
    expect(again.err[0]).toContain("it adopts once");
    expect(held(root)).toMatchObject({ over: {} });
  });
});

describe("after adoption", () => {
  it("fails on a new file over the ceiling, and lowering does not hide it", async () => {
    const root = scratch({ "src/a.ts": lines(10) });
    await run(root, "--adopt");
    write(root, "src/new.ts", lines(801));
    git(root, "add", "-A");
    expect((await run(root)).code).toBe(1);
    const lowered = await run(root, "--lower");
    expect(lowered.code).toBe(1);
    expect(lowered.err[0]).toContain("src/new.ts: 801 lines");
    expect(held(root)).toMatchObject({ over: {} });
  });

  it("brings the baseline down as files shrink, and only down", async () => {
    const root = scratch({
      "src/big.ts": lines(900),
      "src/bigger.ts": lines(1000),
    });
    await run(root, "--adopt");
    write(root, "src/big.ts", lines(700));
    write(root, "src/bigger.ts", lines(950));
    const stale = await run(root);
    expect(stale.code).toBe(1);
    expect(stale.err.slice(0, 2).join("\n")).toContain(
      "pnpm exec alanos-check-code --baseline code-baseline.json --lower",
    );
    expect((await run(root, "--lower")).code).toBe(0);
    expect(held(root)).toMatchObject({ over: { "src/bigger.ts": 950 } });
    write(root, "src/bigger.ts", lines(951));
    expect((await run(root, "--lower")).code).toBe(1);
    expect(held(root)).toMatchObject({ over: { "src/bigger.ts": 950 } });
  });

  it("writes nothing when there is nothing to lower", async () => {
    const root = scratch({ "src/a.ts": lines(10) });
    baselineOf(root, { over: {} });
    const before = readFileSync(join(root, BASELINE), "utf8");
    expect((await run(root, "--lower")).code).toBe(0);
    expect(readFileSync(join(root, BASELINE), "utf8")).toBe(before);
  });
});

describe("a baseline that cannot be read", () => {
  it("fails, and lowering does not rewrite it", async () => {
    const root = scratch({ "src/a.ts": lines(900) });
    write(root, BASELINE, '{ "ceiling": 5000 }\n');
    for (const args of [[], ["--lower"]]) {
      const outcome = await run(root, ...args);
      expect(outcome.code).toBe(1);
      expect(outcome.err[0]).toContain('"ceiling" is not a key it knows');
    }
    expect(readFileSync(join(root, BASELINE), "utf8")).toBe(
      '{ "ceiling": 5000 }\n',
    );
  });
});

describe("the command's own arguments", () => {
  it("refuses a call it does not understand, and writes nothing", async () => {
    const root = scratch();
    expect((await runCodeCommand([], root)).code).toBe(2);
    expect((await run(root, "--adopt", "--lower")).code).toBe(2);
    expect((await run(root, "--layout", "domain")).code).toBe(2);
    expect((await run(root, "--adopt", "--layout", "other")).code).toBe(2);
    expect((await run(root, "--force")).code).toBe(2);
    expect(existsSync(join(root, BASELINE))).toBe(false);
  });

  it("takes the repository from --root", async () => {
    const root = scratch({ "src/a.ts": lines(10) });
    const outcome = await runCodeCommand(
      ["--root", root, "--baseline", BASELINE, "--adopt"],
      "/",
    );
    expect(outcome.code).toBe(0);
    expect(existsSync(join(root, BASELINE))).toBe(true);
  });
});

describe("a domain made from the template", () => {
  it("meets the standard from its first commit, layers judged", async () => {
    const charter = {
      charterVersion: 1,
      kind: "domain",
      id: "garden",
      repository: "github.com/example/garden-domain",
      purpose: "The owner's garden: what is planted, when, and how it grew.",
      owns: ["what is planted and where"],
      doesNotOwn: [],
      stage: "incubating",
      stageSince: "2026-10-18",
      attention: [],
      provides: [],
      consumes: [],
      ownerLoad: "few",
      cost: [],
      improvement: { cadence: "monthly" },
      domain: {
        timeline: { day: false, periods: [] },
        apps: [],
        consolePage: false,
        onRetirement: "read-only",
      },
    } satisfies DomainCharterInput;
    const target = join(scratch(), "garden-domain");
    await createDomain({
      charter,
      target,
      packageName: "garden-domain",
      kitDependency: "github:example/domain-kit#v0.8.0",
      floor: "1.30",
      owner: "The Owner",
      today: "2026-10-18",
    });
    git(target, "init", "--initial-branch=main");
    git(target, "add", "-A");
    const result = await checkRepository({ root: target, baseline: BASELINE });
    expect(result.faults).toEqual([]);
    expect(result.summary).toMatch(/: [1-9]\d* code files judged/);
    expect(held(target)).toMatchObject({ layout: "domain", over: {} });

    write(target, "src/domain/leak.ts", 'import "../mcp/tools.js";\n');
    git(target, "add", "-A");
    const after = await checkRepository({ root: target, baseline: BASELINE });
    expect(after.faults.map((fault) => fault.rule)).toEqual(["layers"]);
  });
});
