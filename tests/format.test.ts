import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { check } from "prettier";
import { describe, expect, it } from "vitest";
import { formatFor, writeFormatted } from "../src/format/write.js";
import { transitionInsight } from "../src/improvement/transition.js";

// JSON.stringify spreads a short array over lines; Prettier keeps it on one.
const SHORT_ARRAYS = `${JSON.stringify({ tags: ["a", "b"], n: 1 }, null, 2)}\n`;

const repository = async (): Promise<string> =>
  mkdtemp(join(tmpdir(), "kit-format-"));

describe("formatFor", () => {
  it("writes JSON as Prettier would, where JSON.stringify does not", async () => {
    const root = await repository();
    const text = await formatFor(root, "a.json", SHORT_ARRAYS);
    expect(text).toBe('{\n  "tags": ["a", "b"],\n  "n": 1\n}\n');
    expect(await check(text, { filepath: join(root, "a.json") })).toBe(true);
  });

  it("follows the repository's own config", async () => {
    const root = await repository();
    await writeFile(join(root, ".prettierrc"), '{ "useTabs": true }\n');
    const text = await formatFor(root, "a.json", SHORT_ARRAYS);
    expect(text).toBe('{\n\t"tags": ["a", "b"],\n\t"n": 1\n}\n');
  });

  it("formats Markdown", async () => {
    const root = await repository();
    const text = await formatFor(root, "a.md", "# Title\n* one\n* two\n");
    expect(text).toBe("# Title\n\n- one\n- two\n");
  });

  it("leaves a file the repository ignores exactly as given", async () => {
    const root = await repository();
    await writeFile(join(root, ".prettierignore"), "insights/\n");
    await writeFile(join(root, ".gitignore"), "generated/\n");
    expect(await formatFor(root, "insights/ledger.json", SHORT_ARRAYS)).toBe(
      SHORT_ARRAYS,
    );
    expect(await formatFor(root, "generated/x.json", SHORT_ARRAYS)).toBe(
      SHORT_ARRAYS,
    );
  });

  it("leaves a file with no parser exactly as given", async () => {
    const root = await repository();
    const line = `${JSON.stringify({ tags: ["a", "b"] })}\n`;
    expect(await formatFor(root, "audit/actions.jsonl", line)).toBe(line);
  });

  it("writes the text as given when it cannot be parsed", async () => {
    const root = await repository();
    expect(await formatFor(root, "a.json", "{ not json")).toBe("{ not json");
  });

  it("writeFormatted creates the folder and writes the formatted text", async () => {
    const root = await repository();
    const path = await writeFormatted(root, "deep/er/a.json", SHORT_ARRAYS);
    expect(await readFile(path, "utf8")).toBe(
      '{\n  "tags": ["a", "b"],\n  "n": 1\n}\n',
    );
  });
});

describe("transitionInsight writes a formatted ledger", () => {
  const seed = async (prettierignore?: string): Promise<string> => {
    const root = await repository();
    if (prettierignore !== undefined)
      await writeFile(join(root, ".prettierignore"), prettierignore);
    await mkdir(join(root, "insights"), { recursive: true });
    await writeFile(
      join(root, "insights", "ledger.json"),
      JSON.stringify({
        schemaVersion: "insights-ledger-v1",
        domain: "example",
        updatedAt: "2026-09-20T00:00:00Z",
        items: [
          {
            id: "a",
            title: "An idea",
            status: "proposal",
            score: 8,
            dimensions: Object.fromEntries(
              ["impact", "relevance", "ease", "maturity", "fit"].map((d) => [
                d,
                { score: 7, reason: "stated" },
              ]),
            ),
            sources: [],
            citesFederation: ["one", "two"],
            firstProposed: "2026-09-01",
            lastAssessed: "2026-09-20",
            runs: 1,
            missedRuns: 0,
            report: "insights/a.md",
            cite_as: "example:a",
          },
        ],
      }),
    );
    return root;
  };
  const input = {
    requestId: "req-12345678",
    id: "a",
    to: "rejected",
    reason: "not now",
  };

  it("passes the repository's format check after the write", async () => {
    const root = await seed();
    const result = await transitionInsight(root, input, "2026-09-21T00:00:00Z");
    expect(result.accepted).toBe(true);
    const path = join(root, "insights", "ledger.json");
    const text = await readFile(path, "utf8");
    expect(text).toContain('"citesFederation": ["one", "two"]');
    expect(await check(text, { filepath: path })).toBe(true);
  });

  it("writes it as before where the repository ignores insights/", async () => {
    const root = await seed("insights/\n");
    await transitionInsight(root, input, "2026-09-21T00:00:00Z");
    const text = await readFile(join(root, "insights", "ledger.json"), "utf8");
    expect(text).toBe(`${JSON.stringify(JSON.parse(text), null, 2)}\n`);
  });
});
