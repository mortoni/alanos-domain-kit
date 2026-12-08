import { z } from "zod";
import type { McpToolDefinition as KitToolDefinition } from "@alanos/domain-kit";
import type { McpContext } from "../context.js";

/** One MCP tool as this domain declares it; the shape is the kit's (constitution CAP-2, CAP-8). */
export type McpToolDefinition = KitToolDefinition<McpContext>;

/** A day, as the tools that filter by date take it. */
export const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .optional();

/** The id every action carries, so a retry gets the first answer. */
export const requestId = z
  .string()
  .min(8)
  .describe(
    "A unique id for this call. Retry with the same id and you get the same answer.",
  );
