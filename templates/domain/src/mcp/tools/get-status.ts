import { domainStatus } from "../../application/domain-status.js";
import type { McpToolDefinition } from "./shared.js";

export const getStatusTool: McpToolDefinition = {
  name: "get_status",
  kind: "read",
  description:
    "Report whether this domain is ok or degraded, with detail. Standard capability defined by the domain status standard, so callers can surface federation health before a question costs anything.",
  inputShape: {},
  servesEvidenceContent: false,
  handler: () => domainStatus(),
};
