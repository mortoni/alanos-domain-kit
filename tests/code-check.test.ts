import { describe, expect, it } from "vitest";
import {
  EMPTY_BASELINE,
  baselineGrowth,
  parseBaseline,
} from "../src/code/baseline.js";
import { checkCodeShape, loweredBaseline } from "../src/code/check.js";
import { listCodeFiles } from "../src/code/files.js";
import { lines, scratch } from "./code-scratch.js";

const ceilings = { source: 10, test: 20 };

async function judge(
  files: Record<string, string>,
  baseline: Partial<typeof EMPTY_BASELINE> = {},
) {
  const root = scratch(files);
  const listed = listCodeFiles(root);
  const held = { ...EMPTY_BASELINE, ...baseline };
  const shape = await checkCodeShape({
    root,
    files: listed,
    baseline: held,
    ceilings,
  });
  return { shape, held, listed, said: shape.faults.map((f) => f.message) };
}

describe("a file against its ceiling", () => {
  it("passes at the ceiling and fails one line over", async () => {
    const { shape, said } = await judge({
      "src/at.ts": lines(10),
      "src/over.ts": lines(11),
    });
    expect(said).toHaveLength(1);
    expect(said[0]).toContain("src/over.ts: 11 lines, over the ceiling of 10");
    expect(said[0]).toContain("Split it by responsibility");
    expect(shape.over).toEqual({ "src/over.ts": 11 });
  });

  it("gives a test file the test ceiling", async () => {
    const { said } = await judge({
      "tests/a.test.ts": lines(20),
      "tests/b.test.ts": lines(21),
    });
    expect(said).toHaveLength(1);
    expect(said[0]).toContain("tests/b.test.ts: 21 lines");
    expect(said[0]).toContain("ceiling of 20 for a test file");
  });

  it("judges the repository's own test prefixes as tests", async () => {
    const files = { "demo/self.ts": lines(15) };
    expect((await judge(files)).said).toHaveLength(1);
    expect((await judge(files, { tests: ["demo/"] })).said).toEqual([]);
  });
});

describe("a file the baseline holds", () => {
  const files = { "src/big.ts": lines(30) };

  it("passes while it is exactly what the baseline says", async () => {
    expect((await judge(files, { over: { "src/big.ts": 30 } })).said).toEqual(
      [],
    );
  });

  it("fails when it grew by a line", async () => {
    const { said } = await judge(files, { over: { "src/big.ts": 29 } });
    expect(said).toHaveLength(1);
    expect(said[0]).toContain("30 lines, up from the 29");
    expect(said[0]).toContain("only shrinks");
  });

  it("fails until the baseline follows it down", async () => {
    const { said, shape, held, listed } = await judge(files, {
      over: { "src/big.ts": 40 },
    });
    expect(said).toHaveLength(1);
    expect(said[0]).toContain("down from the 40");
    expect(loweredBaseline(held, shape, listed).over).toEqual({
      "src/big.ts": 30,
    });
  });

  it("fails until a file within the ceiling leaves the baseline", async () => {
    const { said, shape, held, listed } = await judge(
      { "src/small.ts": lines(10) },
      { over: { "src/small.ts": 30 } },
    );
    expect(said).toHaveLength(1);
    expect(said[0]).toContain("now within the ceiling of 10");
    expect(loweredBaseline(held, shape, listed).over).toEqual({});
  });

  it("fails on an entry whose file is gone", async () => {
    const { said, shape, held, listed } = await judge(
      {},
      { over: { "src/gone.ts": 30 } },
    );
    expect(said).toHaveLength(1);
    expect(said[0]).toContain("no longer a code file here");
    expect(loweredBaseline(held, shape, listed).over).toEqual({});
  });
});

describe("lowering", () => {
  it("never takes new debt in and never raises a number", async () => {
    const { shape, held, listed } = await judge(
      { "src/held.ts": lines(35), "src/new.ts": lines(50) },
      { over: { "src/held.ts": 30 } },
    );
    expect(shape.faults).toHaveLength(2);
    expect(loweredBaseline(held, shape, listed).over).toEqual({
      "src/held.ts": 30,
    });
  });
});

describe("a file named as data", () => {
  const files = { "src/table.ts": lines(500) };

  it("is not sized when the baseline says why", async () => {
    const { said, shape } = await judge(files, {
      data: { "src/table.ts": "the published scale's items, word for word" },
    });
    expect(said).toEqual([]);
    expect(shape.over).toEqual({});
  });

  it("needs a reason in words", async () => {
    const { said } = await judge(files, { data: { "src/table.ts": "  " } });
    expect(said).toHaveLength(1);
    expect(said[0]).toContain("gives no reason");
  });

  it("is not also held as over the ceiling", async () => {
    const { said } = await judge(files, {
      data: { "src/table.ts": "a table" },
      over: { "src/table.ts": 500 },
    });
    expect(said.some((line) => line.includes("one or the other"))).toBe(true);
  });

  it("fails on an entry whose file is gone", async () => {
    const { said, shape, held, listed } = await judge(
      {},
      { data: { "src/gone.ts": "a table" } },
    );
    expect(said).toHaveLength(1);
    expect(loweredBaseline(held, shape, listed).data).toEqual({});
  });
});

describe("reading a baseline file", () => {
  const problems = (text: string): string[] => {
    const parsed = parseBaseline(text);
    return "problems" in parsed ? parsed.problems : [];
  };

  it("reads a whole one, and one with only some keys", () => {
    expect(parseBaseline("{}")).toEqual({ baseline: EMPTY_BASELINE });
    expect(
      parseBaseline(
        JSON.stringify({ layout: "domain", over: { "src/a.ts": 900 } }),
      ),
    ).toEqual({
      baseline: {
        ...EMPTY_BASELINE,
        layout: "domain",
        over: { "src/a.ts": 900 },
      },
    });
  });

  it("refuses what it does not know, so a slip switches nothing off", () => {
    expect(problems("not json")).toEqual(["it is not JSON"]);
    expect(problems("<<<<<<< HEAD\n{}\n=======\n{}\n>>>>>>> x\n")[0]).toContain(
      "merge conflict",
    );
    expect(problems("[]")).toEqual(["it is not a JSON object"]);
    expect(problems('{"ceiling": 5000}')).toHaveLength(1);
    expect(problems('{"layout": "anything"}')).toHaveLength(1);
    expect(problems('{"over": {"src/a.ts": "900"}}')).toHaveLength(1);
    expect(problems('{"over": {"src/a.ts": 0}}')).toHaveLength(1);
    expect(problems('{"data": {"src/a.ts": true}}')).toHaveLength(1);
    expect(problems('{"tests": "demo/"}')).toHaveLength(1);
    expect(problems('{"tests": [""]}')).toHaveLength(1);
    expect(problems('{"tests": ["demo"]}')).toHaveLength(1);
    expect(problems('{"layout": "toString"}')).toHaveLength(1);
    expect(problems('{"over": {"src/a.ts": 1.5}}')[0]).toContain("src/a.ts");
    expect(problems('{"layerBreaches": [1]}')).toHaveLength(1);
  });
});

describe("what a baseline gained", () => {
  const before = {
    ...EMPTY_BASELINE,
    layout: "domain",
    over: { "src/a.ts": 900, "src/b.ts": 1500 },
    layerBreaches: ["src/application/x.ts -> src/mcp/y"],
  };

  it("is nothing when it only shrank", () => {
    expect(baselineGrowth(before, before)).toEqual([]);
    expect(
      baselineGrowth(before, {
        ...before,
        over: { "src/b.ts": 1400 },
        layerBreaches: [],
      }),
    ).toEqual([]);
  });

  it("names a raised number, a new entry, a new import and a lost layout", () => {
    expect(
      baselineGrowth(before, {
        ...EMPTY_BASELINE,
        over: { "src/a.ts": 901, "src/b.ts": 1500, "src/c.ts": 2000 },
        layerBreaches: [
          ...before.layerBreaches,
          "src/domain/z.ts -> src/mcp/y",
        ],
      }),
    ).toEqual([
      'its layout was "domain" and is now gone, which would stop its layers being judged',
      "src/a.ts was raised from 900 to 901",
      "src/c.ts was added",
      "the import src/domain/z.ts -> src/mcp/y was added",
    ]);
  });

  it("lets an entry follow a file git sees as renamed, never grow on the way", () => {
    const renamed = new Map([["src/moved.ts", "src/a.ts"]]);
    const moved = (lines: number) => ({
      ...before,
      over: { "src/moved.ts": lines, "src/b.ts": 1500 },
    });
    expect(baselineGrowth(before, moved(900), renamed)).toEqual([]);
    expect(baselineGrowth(before, moved(850), renamed)).toEqual([]);
    expect(baselineGrowth(before, moved(901), renamed)).toEqual([
      "src/moved.ts was raised from 900 to 901 as it was renamed from src/a.ts",
    ]);
    // No rename git can see: the entry appeared from nothing.
    expect(baselineGrowth(before, moved(900))).toEqual([
      "src/moved.ts was added",
    ]);
  });

  it("never lets one entry stand in for another that only shrank or went", () => {
    // The held file is still here, under its ceiling now; a new one is typed in.
    expect(
      baselineGrowth(before, { ...before, over: { "src/c.ts": 800 } }),
    ).toEqual(["src/c.ts was added"]);
    // The rename's old path is still held: it is a copy, not a move.
    expect(
      baselineGrowth(
        before,
        { ...before, over: { ...before.over, "src/c.ts": 900 } },
        new Map([["src/c.ts", "src/a.ts"]]),
      ),
    ).toEqual(["src/c.ts was added"]);
    // An import put right, and another outward import typed in its place.
    expect(
      baselineGrowth(before, {
        ...before,
        layerBreaches: ["src/application/other.ts -> src/cli/z"],
      }),
    ).toEqual(["the import src/application/other.ts -> src/cli/z was added"]);
  });

  it("lets a held import follow either of its files through a rename", () => {
    expect(
      baselineGrowth(
        before,
        {
          ...before,
          layerBreaches: ["src/application/renamed.ts -> src/mcp/y"],
        },
        new Map([["src/application/renamed.ts", "src/application/x.ts"]]),
      ),
    ).toEqual([]);
    expect(
      baselineGrowth(
        before,
        {
          ...before,
          layerBreaches: ["src/application/x.ts -> src/mcp/tools/y"],
        },
        new Map([["src/mcp/tools/y.ts", "src/mcp/y.ts"]]),
      ),
    ).toEqual([]);
  });

  it("fails on a new test prefix, and leaves a new data file to the reviewer", () => {
    expect(
      baselineGrowth(before, {
        ...before,
        data: { "src/table.ts": "a table" },
      }),
    ).toEqual([]);
    expect(baselineGrowth(before, { ...before, tests: ["src/"] })).toEqual([
      'the test prefix "src/" was added, which raises the ceiling for every file under it',
    ]);
    const withDemo = { ...before, tests: ["demo/"] };
    expect(baselineGrowth(withDemo, withDemo)).toEqual([]);
  });
});
