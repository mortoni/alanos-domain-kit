import { codeConformance } from "@alanos/domain-kit/testing";

/** One responsibility per file, under the ceiling, imports pointing inward (the code standard). */
codeConformance({
  root: new URL("..", import.meta.url),
  baseline: "code-baseline.json",
});
