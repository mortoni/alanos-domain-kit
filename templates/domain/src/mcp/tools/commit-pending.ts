import { commitPending } from "../../application/git-commit.js";
import { type McpToolDefinition, requestId } from "./shared.js";

export const commitPendingTool: McpToolDefinition = {
  name: "commit_pending",
  kind: "action",
  withheldFromModels: true,
  description:
    "The owner committing, from his application, everything this domain wrote and has not committed: the `owned` half of list_changes, and nothing else. Never code, never his own files, never a push. Withheld from models (constitution CAP-8, EV-14).",
  inputShape: { requestId },
  servesEvidenceContent: false,
  handler: (context, input) => commitPending(context.repositoryRoot, input),
};
