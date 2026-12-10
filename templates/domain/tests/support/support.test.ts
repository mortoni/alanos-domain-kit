import { describe, expect, it } from "vitest";
import { isCommitted, skipUnlessCommitted } from "./committed.js";
import { canListen } from "./listening.js";

/**
 * The two helpers a test reaches for when it cannot run everywhere the check
 * does (the autopilot's closed domain check holds only the code, in a sandbox
 * that refuses every listener). Each skips with its reason; neither hides a
 * failure: a file git tracks that is missing still fails its own test, and a
 * listener refused for any reason but the sandbox's is thrown.
 */
describe("the tests' support", () => {
  it("calls a file that is not in the repository not committed", () => {
    expect(isCommitted("no-such-file-anywhere.json")).toBe(false);
  });

  it("skips a test, saying why, only where the file is not committed", () => {
    const skipped: Array<[boolean, string | undefined]> = [];
    skipUnlessCommitted({ skip: (condition, note) => skipped.push([condition, note]) }, "no-such-file-anywhere.json");
    expect(skipped).toEqual([
      [true, "no-such-file-anywhere.json is not committed here: the closed check holds only code"],
    ]);
  });

  it("knows whether this process may listen on loopback", () => {
    expect(typeof canListen).toBe("boolean");
  });
});
