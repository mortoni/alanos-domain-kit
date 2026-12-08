import { listUpdates } from "../../application/improvement-reads.js";
import type { McpToolDefinition } from "./shared.js";

export const listUpdatesTool: McpToolDefinition = {
  name: "list_updates",
  kind: "read",
  description:
    "What has moved underneath this domain: outdated packages, security advisories and engine constraints, as the federation's nightly dependency audit last recorded them for this repository. Deterministic, no model and no rubric. Standard Alan OS improvement read.",
  inputShape: {},
  servesEvidenceContent: false,
  handler: (context) =>
    listUpdates(context.repositoryRoot, new Date().toISOString()),
};
