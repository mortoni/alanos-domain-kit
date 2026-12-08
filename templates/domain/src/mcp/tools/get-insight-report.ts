import { z } from "zod";
import { getInsightReport } from "../../application/improvement-reads.js";
import type { McpToolDefinition } from "./shared.js";

export const getInsightReportTool: McpToolDefinition = {
  name: "get_insight_report",
  kind: "read",
  description:
    "The full report behind one insight: what it is, why it matters to this domain, what would change, and the plan an executor can follow. Takes the insight id. Standard Alan OS improvement read.",
  inputShape: {
    id: z
      .string()
      .min(1)
      .describe("Insight id, as returned by list_insights."),
  },
  servesEvidenceContent: false,
  handler: (context, input) => {
    const { id } = z
      .object({ id: z.string().min(1) })
      .strict()
      .parse(input);
    return getInsightReport(
      context.repositoryRoot,
      id,
      new Date().toISOString(),
    );
  },
};
