import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { checkRepository } from "../code/repository.js";

/**
 * The code standard conformance suite (Alan OS `docs/02-standards/code.md`).
 *
 * Federation code is read by agents, each starting cold, so a file holds one
 * responsibility and stays under the standard's ceiling, and imports point
 * inward. This suite fails on new debt and on a baseline that is no longer
 * true; the baseline is the repository's own file and arrives by its path.
 * Call it from one test file:
 *
 *     codeConformance({
 *       root: new URL("..", import.meta.url),
 *       baseline: "code-baseline.json",
 *     });
 *
 * A failure lists each fault with what to do about it. The same check as a
 * command, which can also bring the baseline down:
 * `pnpm exec alanos-check-code --baseline code-baseline.json --lower`.
 */
export function codeConformance(options: {
  root: string | URL;
  baseline: string;
}): void {
  const root =
    options.root instanceof URL ? fileURLToPath(options.root) : options.root;

  describe("the code standard", () => {
    it("holds every code file to its ceiling, its layer and the baseline", async () => {
      const result = await checkRepository({
        root,
        baseline: options.baseline,
      });
      expect(result.faults.map((fault) => fault.message)).toEqual([]);
    });
  });
}
