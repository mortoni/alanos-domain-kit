import { listChanges } from "../../application/git-commit.js";
import type { McpToolDefinition } from "./shared.js";

export const listChangesTool: McpToolDefinition = {
  name: "list_changes",
  kind: "read",
  withheldFromModels: true,
  description:
    "What has changed in this domain's repository and is not committed, for the owner's application: `owned` is what this domain writes and commit_pending would commit, `other` is everything else, which nothing here ever commits. Paths and a status only, never content. Withheld from models (constitution CAP-8, EV-14).",
  inputShape: {},
  servesEvidenceContent: false,
  handler: (context) =>
    listChanges(context.repositoryRoot, new Date().toISOString()),
};
