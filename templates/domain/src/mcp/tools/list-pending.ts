import { DOMAIN_ID } from "../../domain/contract.js";
import { pendingItems, readPendingGit } from "../../application/improvement-reads.js";
import type { McpToolDefinition } from "./shared.js";

export const listPendingTool: McpToolDefinition = {
  name: "list_pending",
  kind: "read",
  description:
    "What this domain needs its owner for: files it wrote and did not commit, and a repository with no remote. Derived from state on every call; each item says how to clear it. Standard Alan OS improvement read.",
  inputShape: {},
  servesEvidenceContent: false,
  handler: async (context) => ({
    domain: DOMAIN_ID,
    generatedAt: new Date().toISOString(),
    items: pendingItems(await readPendingGit(context.repositoryRoot)),
  }),
};
