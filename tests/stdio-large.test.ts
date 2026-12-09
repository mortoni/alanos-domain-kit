import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { describe, expect, it } from "vitest";
import { MAX_STDIO_MESSAGE_BYTES } from "../src/index.js";

/**
 * A document rides in a call as base64. A 12 MB file is a 16 MB message,
 * past the SDK's 10 MB default, which closed the connection before the domain
 * saw the call. Runs against the built dist, as tests/stdio-eras.test.ts.
 */
const server = fileURLToPath(
  new URL("./fixtures/stdio-server.mjs", import.meta.url),
);
const MB = 1024 * 1024;

const measure = async (fileBytes: number, env: Record<string, string> = {}) => {
  const client = new Client({ name: "large-test", version: "0.0.0" });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [server],
      env: { ...(process.env as Record<string, string>), ...env },
      // The client reads the answer; it is not what is under test.
      maxBufferSize: 64 * MB,
    } as ConstructorParameters<typeof StdioClientTransport>[0]),
  );
  try {
    return await client.callTool({
      name: "measure_document",
      arguments: { contentBase64: randomBytes(fileBytes).toString("base64") },
    });
  } finally {
    await client.close();
  }
};

describe("serveMcpStdio reads a large document", () => {
  it("is 40 MB, room for a 20 MB original in base64", () => {
    expect(MAX_STDIO_MESSAGE_BYTES).toBe(40 * MB);
    expect(Math.ceil((20 * MB) / 3) * 4).toBeLessThan(MAX_STDIO_MESSAGE_BYTES);
  });

  it("answers a 12 MB document, a 16 MB message", async () => {
    const result = await measure(12 * MB);
    expect(result.structuredContent).toEqual({ bytes: 12 * MB });
  }, 30_000);

  it("answers a 20 MB document, the most a domain accepts", async () => {
    const result = await measure(20 * MB);
    expect(result.structuredContent).toEqual({ bytes: 20 * MB });
  }, 30_000);

  it("closed the connection at the SDK's 10 MB default", async () => {
    await expect(
      measure(12 * MB, { STDIO_TEST_MAX_BYTES: String(10 * MB) }),
    ).rejects.toThrow(/closed/i);
  }, 30_000);
});
