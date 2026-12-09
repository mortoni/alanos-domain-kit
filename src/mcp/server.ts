import { McpServer } from "@modelcontextprotocol/server";
import type { CallToolResult, Transport } from "@modelcontextprotocol/server";
import {
  StdioServerTransport,
  serveStdio,
} from "@modelcontextprotocol/server/stdio";
import type { StdioServerHandle } from "@modelcontextprotocol/server/stdio";
import { z } from "zod";
import { acceptMissingArguments } from "./accept-missing-arguments.js";
import type { McpToolDefinition } from "./tool.js";

const isRejection = (result: unknown): boolean =>
  typeof result === "object" &&
  result !== null &&
  "accepted" in result &&
  (result as { accepted: unknown }).accepted === false;

/**
 * Written as a one-member union rather than a string so a remote surface
 * cannot be requested by accident. Evidence content never leaves the machine
 * through any federated interface (constitution VIS-6, VIS-7), and the type
 * system is a cheaper guard than a review.
 */
export type McpSurface = "mcpLocal";

export interface CreateMcpServerOptions<TContext> {
  /** The server's published name, usually the repository name. */
  readonly name: string;
  readonly version: string;
  readonly tools: readonly McpToolDefinition<TContext>[];
  readonly surface?: McpSurface;
}

/**
 * A result past this many characters is not repeated as text. MCP clients cap
 * one stdio message (the SDK's default is 10 MB), and every result is sent
 * twice, as text and as structuredContent. An original shown beside its
 * transcription is mostly base64, and in Health a 4 MB guideline doubled went
 * past the cap and closed the connection (2026-10-11). Callers read
 * structuredContent. Taken into the kit from Health in 0.5.0.
 */
export const MAX_TEXT_COPY = 1_000_000;

/** The text copy of a result: the JSON, or a line saying it is in structuredContent. */
export function textOf(result: unknown): string {
  const text = JSON.stringify(result, null, 2);
  if (text.length <= MAX_TEXT_COPY) return text;
  return `The result is ${text.length} characters, too large to repeat as text. It is in structuredContent.`;
}

/**
 * The MCP interface over the same services the domain's CLI uses. This layer
 * owns wire concerns only: no reads, no filtering, no policy.
 */
export function createMcpServer<TContext>(
  context: TContext,
  options: CreateMcpServerOptions<TContext>,
): McpServer {
  const surface: McpSurface = options.surface ?? "mcpLocal";
  const server = new McpServer({
    name: options.name,
    version: options.version,
  });

  for (const tool of options.tools) {
    // Belt as well as braces: if the surface type is ever widened, this throws
    // at boot rather than quietly serving evidence content to a remote caller.
    if (tool.servesEvidenceContent && surface !== "mcpLocal") {
      throw new Error(
        `${tool.name} serves evidence content and may only be registered on a local surface (constitution VIS-6)`,
      );
    }

    const run = async (input: unknown): Promise<CallToolResult> => {
      try {
        const result = await tool.handler(context, input);
        return {
          content: [{ type: "text", text: textOf(result) }],
          structuredContent: result as Record<string, unknown>,
          /**
           * A structured rejection is a real answer, not a broken call, so it
           * keeps its shape. It is also flagged as an error, because a caller
           * that does not read the payload must still notice that nothing was
           * written.
           */
          ...(isRejection(result) ? { isError: true } : {}),
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: error instanceof Error ? error.message : String(error),
            },
          ],
          isError: true,
        };
      }
    };

    /**
     * A tool that takes nothing is registered with no input schema at all.
     *
     * Registering an EMPTY object schema makes the SDK validate the
     * arguments, and a client that calls a no-argument tool without an
     * `arguments` field then gets "expected object, received undefined".
     * `get_status` is the capability every caller reaches for first, and the
     * status standard says it takes no arguments, so failing there would make
     * the domain look down when it is fine.
     */
    if (Object.keys(tool.inputShape).length === 0) {
      server.registerTool(
        tool.name,
        { description: tool.description },
        async (): Promise<CallToolResult> => run({}),
      );
    } else {
      server.registerTool(
        tool.name,
        {
          description: tool.description,
          inputSchema: z.object(tool.inputShape),
        },
        async (input: unknown): Promise<CallToolResult> => run(input),
      );
    }
  }

  return server;
}

/**
 * The largest single message a domain reads over stdio: 40 MB, what the
 * runtime reads back from a domain. The SDK's default is 10 MB, and a
 * document rides in a call as base64, a third larger than the file, so at
 * the default any document over about 7.5 MB closed the connection before
 * the domain saw it. Domains accept originals up to 20 MB, about 27 MB once
 * encoded.
 */
export const MAX_STDIO_MESSAGE_BYTES = 40 * 1024 * 1024;

/**
 * Serve a domain over stdio, the way every domain's MCP entrypoint should.
 *
 * Both protocol eras are served from the same factory: a 2025-era client
 * (an `initialize` opening, which is what today's runtime and Claude Code
 * send) is pinned to a legacy instance, and a 2026-07-28 client gets the
 * modern path. The transport carries the same missing-`arguments` tolerance
 * as {@link connectMcpServer}, and reads messages up to
 * {@link MAX_STDIO_MESSAGE_BYTES} unless `maxMessageBytes` says otherwise.
 */
export const serveMcpStdio = (
  factory: () => McpServer,
  options: {
    readonly onerror?: (error: Error) => void;
    readonly maxMessageBytes?: number;
  } = {},
): StdioServerHandle =>
  serveStdio(factory, {
    transport: acceptMissingArguments(
      new StdioServerTransport(undefined, undefined, {
        maxBufferSize: options.maxMessageBytes ?? MAX_STDIO_MESSAGE_BYTES,
      }),
    ),
    ...(options.onerror === undefined ? {} : { onerror: options.onerror }),
  });

/**
 * Connect the server to a transport.
 *
 * This serves 2025-era clients only. A stdio entrypoint uses
 * {@link serveMcpStdio}; this remains for tests over an in-memory pair and
 * for any custom transport.
 *
 * Always through this, never `server.connect` directly, so every surface gets
 * the same tolerance for a client that omits `arguments` on a call whose
 * inputs are all optional. See accept-missing-arguments.ts.
 */
export const connectMcpServer = async (
  server: McpServer,
  transport: Transport,
): Promise<void> => server.connect(acceptMissingArguments(transport));
