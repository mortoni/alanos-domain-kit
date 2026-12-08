import { z } from "zod";
import { listInsights } from "../../application/improvement-reads.js";
import { INSIGHT_STATUSES } from "../../domain/improvement.js";
import { type McpToolDefinition, date } from "./shared.js";

export const listInsightsTool: McpToolDefinition = {
  name: "list_insights",
  kind: "read",
  description:
    "Proposals for improving this domain, from the improvement run: each scored with reasons, with sources, a report and a lifecycle the owner controls. With no arguments, open proposals and accepted insights at or above the threshold, highest score first. Standard Alan OS improvement read.",
  inputShape: {
    status: z
      .enum([...INSIGHT_STATUSES, "all"])
      .optional()
      .describe(
        "One lifecycle status, or all. Default: proposal and accepted.",
      ),
    minScore: z
      .number()
      .min(0)
      .max(10)
      .optional()
      .describe("Lower bound on the score."),
    since: date.describe("Only insights assessed on or after this date."),
  },
  servesEvidenceContent: false,
  handler: (context, input) => {
    const options = z
      .object({
        status: z.enum([...INSIGHT_STATUSES, "all"]).optional(),
        minScore: z.number().min(0).max(10).optional(),
        since: date,
      })
      .strict()
      .parse(input ?? {});
    return listInsights(
      context.repositoryRoot,
      new Date().toISOString(),
      options,
    );
  },
};
