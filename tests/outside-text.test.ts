import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ManifestProblem,
  OUTSIDE_TEXT_KINDS,
  emitManifest,
  type ManifestToolLike,
} from "../src/index.js";

const BODY = {
  manifestVersion: 1,
  domain: "example",
  contractVersion: "1.75",
  description: "An example domain.",
};
const IMPROVEMENT = {
  brief: "docs/00-brief.md",
  threshold: 7,
  watch: ["a topic"],
};
const STATUS: ManifestToolLike = {
  name: "get_status",
  kind: "read",
  description: "The status read.",
};

async function scratch(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "kit-outside-"));
  await mkdir(join(root, "docs"), { recursive: true });
  await writeFile(join(root, "docs", "00-brief.md"), "# Brief\n", "utf8");
  return root;
}

type Read = { name: string; outsideText?: string[] };

async function emit(
  tools: readonly ManifestToolLike[],
  planned?: {
    read?: Record<string, unknown>[];
    action?: Record<string, unknown>[];
  },
): Promise<Read[]> {
  const root = await scratch();
  await emitManifest({
    repositoryRoot: root,
    body: BODY,
    tools,
    ...(planned ? { planned } : {}),
    improvement: IMPROVEMENT,
    checkOnly: false,
  });
  const m = JSON.parse(
    await readFile(join(root, "domain-manifest.json"), "utf8"),
  ) as {
    capabilities: { read: Read[] };
  };
  return m.capabilities.read;
}

describe("outsideText (MAN-S27)", () => {
  it("publishes the kinds a read declares, and nothing on a read that declares none", async () => {
    const reads = await emit([
      STATUS,
      {
        name: "read_mail",
        kind: "read",
        description: "Mail others sent.",
        outsideText: ["mail", "documents"],
      },
    ]);
    expect(reads.find((r) => r.name === "get_status")).not.toHaveProperty(
      "outsideText",
    );
    expect(reads.find((r) => r.name === "read_mail")?.outsideText).toEqual([
      "mail",
      "documents",
    ]);
  });

  it("refuses outsideText on an action", async () => {
    await expect(
      emit([
        STATUS,
        {
          name: "send",
          kind: "action",
          description: "An action.",
          outsideText: ["mail"],
        },
      ]),
    ).rejects.toThrow(/only a read carries outside text/);
  });

  it("refuses a kind the schema does not name, an empty list and a repeated kind", async () => {
    const bad = (outsideText: unknown): ManifestToolLike =>
      ({
        name: "read_x",
        kind: "read",
        description: "A read.",
        outsideText,
      }) as unknown as ManifestToolLike;
    await expect(emit([STATUS, bad(["gossip"])])).rejects.toThrow(/gossip/);
    await expect(emit([STATUS, bad([])])).rejects.toThrow(ManifestProblem);
    await expect(emit([STATUS, bad(["web", "web"])])).rejects.toThrow(/twice/);
  });

  it("holds planned capabilities to the same rule", async () => {
    const planned = {
      name: "someday",
      status: "planned",
      interfaces: ["mcpLocal"],
      outsideText: ["web"],
    };
    expect(
      (await emit([STATUS], { read: [planned] })).at(-1)?.outsideText,
    ).toEqual(["web"]);
    await expect(emit([STATUS], { action: [planned] })).rejects.toThrow(
      ManifestProblem,
    );
    await expect(
      emit([STATUS], { read: [{ ...planned, outsideText: ["rumour"] }] }),
    ).rejects.toThrow(/rumour/);
  });

  it("names the eight kinds of the manifest schema, in its order", () => {
    expect(OUTSIDE_TEXT_KINDS).toEqual([
      "mail",
      "speech",
      "web",
      "feeds",
      "documents",
      "listings",
      "books",
      "advisories",
    ]);
  });
});
