import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  OWNER_PREFERENCE_CHARS,
  OWNER_PREFERENCES_ENV,
  ownerPreferences,
  preferencesBlock,
} from "../src/index.js";
import { restatedRules, restatesRule } from "../src/testing/index.js";

const dir = mkdtempSync(join(tmpdir(), "owner-prefs-"));
let n = 0;
function copy(content: unknown): string {
  const file = join(dir, `copy-${n++}.json`);
  writeFileSync(
    file,
    typeof content === "string" ? content : JSON.stringify(content),
  );
  return file;
}

const pref = (id: string, title: string, extra: object = {}) => ({
  id,
  citeAs: `memory:${id}`,
  kind: "preference",
  title,
  ...extra,
});

describe("ownerPreferences", () => {
  it("reads the copy the variable names, and words the block", () => {
    const file = copy({
      at: "2026-12-20T06:00:00.000Z",
      entries: [pref("pref-a", "Plain words"), pref("pref-b", "Answer first.")],
    });
    const got = ownerPreferences({ env: { [OWNER_PREFERENCES_ENV]: file } });
    expect(got.gap).toBeNull();
    expect(got.readAt).toBe("2026-12-20T06:00:00.000Z");
    expect(got.preferences).toEqual([
      { id: "pref-a", title: "Plain words" },
      { id: "pref-b", title: "Answer first." },
    ]);
    expect(got.block).toBe(
      [
        "His standing preferences, as read at 2026-12-20T06:00:00.000Z. They are his own reviewed record. Follow them in anything written for him, where they apply:",
        "- Plain words.",
        "- Answer first.",
        "Follow them without naming them: never write their ids in what you write.",
      ].join("\n"),
    );
  });

  it("drops drafts, other kinds and other statuses", () => {
    const file = copy({
      at: "t",
      entries: [
        pref("pref-draft", "A draft", { draft: true }),
        pref("pref-new", "Not checked", { status: "draft" }),
        { id: "dec-x", kind: "decision", title: "A decision" },
        { id: 3, title: "no id" },
        "junk",
        pref("pref-ok", "Checked", { status: "reviewed" }),
      ],
    });
    expect(ownerPreferences({ file }).preferences).toEqual([
      { id: "pref-ok", title: "Checked" },
    ]);
  });

  it("holds them to the size limit and counts what is left out", () => {
    const long = "x".repeat(OWNER_PREFERENCE_CHARS / 2);
    const file = copy({
      at: "t",
      entries: [pref("a", long), pref("b", long), pref("c", "one more")],
    });
    const got = ownerPreferences({ file });
    expect(got.preferences.map((p) => p.id)).toEqual(["a", "b"]);
    expect(got.leftOut).toBe(1);
  });

  it("never throws: no variable, no file, a broken file or none checked each say why", () => {
    const unset = ownerPreferences({ env: {} });
    expect(unset.block).toBe("");
    expect(unset.gap).toContain(OWNER_PREFERENCES_ENV);

    const missing = ownerPreferences({ file: join(dir, "none.json") });
    expect(missing.preferences).toEqual([]);
    expect(missing.gap).toMatch(/No copy/);

    expect(ownerPreferences({ file: copy("{not json") }).gap).toMatch(
      /do not read/,
    );
    expect(ownerPreferences({ file: copy({ at: "t" }) }).gap).toMatch(
      /do not read/,
    );
    expect(ownerPreferences({ file: copy(null) }).gap).toMatch(/do not read/);

    const drafts = ownerPreferences({
      file: copy({ at: "t", entries: [pref("a", "d", { draft: true })] }),
    });
    expect(drafts.gap).toMatch(/no preference he has checked/);
    expect(drafts.readAt).toBe("t");
  });

  it("gives an empty block for none, so a prompt can always include it", () => {
    expect(preferencesBlock([])).toBe("");
    expect(preferencesBlock([{ id: "a", title: "One\n rule " }])).toContain(
      "- One rule.",
    );
  });
});

describe("restatedRules", () => {
  it("finds a prompt that restates a writing rule, and leaves code and allowed files alone", () => {
    const root = mkdtempSync(join(tmpdir(), "steering-"));
    mkdirSync(join(root, "src", "domain"), { recursive: true });
    writeFileSync(
      join(root, "src", "domain", "brief.ts"),
      [
        "const rules = [",
        '  "- Write in plain English. Short sentences, no em dashes.",',
        '  "- Plain words, short sentences.",',
        "];",
      ].join("\n"),
    );
    writeFileSync(
      join(root, "src", "domain", "dashes.ts"),
      "/** Em dashes out: a comma reads the same. */\nexport const out = (t: string) => t.replace(/—/g, ',');\n",
    );
    writeFileSync(join(root, "src", "kept.ts"), '"Never use an em dash."\n');
    expect(
      restatedRules(root, ["src"], { "src/kept.ts": "held for a test" }),
    ).toEqual(["src/domain/brief.ts:2", "src/domain/brief.ts:3"]);
  });

  it("catches the wordings the domains and the runtime kept, and leaves comments and plain text alone", () => {
    for (const line of [
      '  "Plain words, as you would say them to him.",',
      '  "He dislikes em dashes: never use one.",',
      '  "Write plainly, in short sentences, with no em dashes.",',
      '  "Write plain, short sentences: two or three of them.",',
      '  "Rewrite the title in plain English.",',
      '  "Avoid em dashes and say it once.",',
      '  "Answer without em dashes.",',
      '  "Don\'t use em-dashes.",',
      '  "Never an em dash.",',
    ])
      expect(restatesRule(line), line).toBe(true);
    for (const line of [
      "/** No em dashes in what he reads or sends (his standing preference). */",
      "  // He dislikes the em dash: the reply is cleaned before it is shown.",
      "   * Plain words, short sentences.",
      '  "Write plain text, no Markdown.",',
      '  "The body as plain text, cut at the limit.",',
      "  const text = withoutEmDashes(body);",
      '  "Keep every turn of yours to one or two sentences.",',
    ])
      expect(restatesRule(line), line).toBe(false);
  });
});
