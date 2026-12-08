import { z } from "zod";
import { AUDIT_LOG } from "../../application/audit-log.js";
import { transitionInsight } from "../../application/transition-insight.js";
import { DOMAIN_ID } from "../../domain/contract.js";
import { commitPaths } from "../../application/git-commit.js";
import { INSIGHTS_DIR_NAME, OWNER_TRANSITIONS } from "../../domain/improvement.js";
import { type McpToolDefinition, requestId } from "./shared.js";

export const transitionInsightTool: McpToolDefinition = {
  name: "transition_insight",
  kind: "action",
  description:
    "Record the owner's decision on one insight: accepted, rejected, or implemented. Accepting requires the decision entry it cites back to, rejecting requires a reason, and implemented requires the commit. Every call carries a request id, and a repeated id returns the original answer. The decision is committed as it is recorded (constitution IMP-3, EV-14).",
  inputShape: {
    requestId,
    id: z
      .string()
      .min(1)
      .describe("Insight id, as returned by list_insights."),
    to: z.enum(OWNER_TRANSITIONS).describe("The status to move to."),
    decision: z.string().optional().describe("Required to accept."),
    reason: z.string().optional().describe("Required to reject."),
    commit: z.string().optional().describe("Required for implemented."),
    by: z.string().optional().describe("Who decided. Defaults to the owner."),
  },
  servesEvidenceContent: false,
  handler: async (context, input) => {
    const result = await transitionInsight(context.repositoryRoot, input);
    if (!result.accepted || result.replayed) return result;
    const commit = await commitPaths(
      context.repositoryRoot,
      [`${INSIGHTS_DIR_NAME}/ledger.json`, AUDIT_LOG],
      `${DOMAIN_ID}: insight ${result.id} ${result.status}\n\nThe owner's decision, recorded by transition_insight (constitution EV-14).`,
    );
    return { ...result, commit };
  },
};
