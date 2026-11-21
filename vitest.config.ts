import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Each run gets a temp folder of its own, removed when it ends (21 Nov 2026: 8,839 were left).
    globalSetup: ["tests/own-tmp.ts"],
    include: ["tests/**/*.test.ts"],
    envDir: false,
  },
});
