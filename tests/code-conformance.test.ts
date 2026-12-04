import { codeConformance } from "../src/testing/index.js";

/** The kit holds itself to the standard it ships. */
codeConformance({
  root: new URL("..", import.meta.url),
  baseline: "code-baseline.json",
});
