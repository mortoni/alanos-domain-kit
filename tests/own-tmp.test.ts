import { tmpdir } from "node:os";
import { basename } from "node:path";
import { describe, expect, it } from "vitest";

describe("the run's temp folder (tests/own-tmp.ts)", () => {
  it("is the run's own, so it goes when the run ends", () => {
    expect(basename(tmpdir())).toMatch(/^alanos-tests-/);
  });
});
