/**
 * A domain-shaped stdio server for tests/stdio-eras.test.ts and
 * tests/stdio-large.test.ts, served exactly as a domain entrypoint serves
 * itself. Runs from the built dist. STDIO_TEST_MAX_BYTES, when set, stands in
 * for a domain's own maxMessageBytes.
 */
import { createMcpServer, serveMcpStdio } from "../../dist/index.js";
import { z } from "zod";

const TOOLS = [
  {
    name: "get_status",
    kind: "read",
    description: "Takes no arguments.",
    inputShape: {},
    servesEvidenceContent: false,
    handler: () => ({ status: "ok" }),
  },
  {
    name: "list_things",
    kind: "read",
    description: "Every input optional.",
    inputShape: { limit: z.number().int().positive().optional() },
    servesEvidenceContent: false,
    handler: (_context, input) => ({ limit: input.limit ?? null }),
  },
  {
    name: "measure_document",
    kind: "read",
    description: "Answers how many bytes a base64 document holds.",
    inputShape: { contentBase64: z.string() },
    servesEvidenceContent: false,
    handler: (_context, input) => ({
      bytes: Buffer.from(input.contentBase64, "base64").length,
    }),
  },
];

const limit = process.env["STDIO_TEST_MAX_BYTES"];

serveMcpStdio(
  () =>
    createMcpServer(
      {},
      { name: "eras-under-test", version: "0.0.0", tools: TOOLS },
    ),
  limit === undefined ? {} : { maxMessageBytes: Number(limit) },
);
