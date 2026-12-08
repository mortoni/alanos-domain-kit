/**
 * This domain's MCP tools, in the order they are listed. Each tool is a file of
 * its own in tools/, named after it (get_status in tools/get-status.ts); what
 * two tools share is in tools/shared.ts. A new tool is a new file there and one
 * line here.
 */
import { getStatusTool } from "./tools/get-status.js";
import { listPendingTool } from "./tools/list-pending.js";
import { listUpdatesTool } from "./tools/list-updates.js";
import { listInsightsTool } from "./tools/list-insights.js";
import { getInsightReportTool } from "./tools/get-insight-report.js";
import { listChangesTool } from "./tools/list-changes.js";
import { transitionInsightTool } from "./tools/transition-insight.js";
import { commitPendingTool } from "./tools/commit-pending.js";
import type { McpToolDefinition } from "./tools/shared.js";

export type { McpToolDefinition };

export const MCP_TOOLS: readonly McpToolDefinition[] = [
  getStatusTool,
  listPendingTool,
  listUpdatesTool,
  listInsightsTool,
  getInsightReportTool,
  listChangesTool,
  transitionInsightTool,
  commitPendingTool,
];
