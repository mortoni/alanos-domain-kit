import { createServer } from "node:net";

/**
 * Whether this process may listen on loopback. The autopilot's closed domain check runs the tests in a sandbox that
 * refuses any listener (EPERM), so a test that needs a real server is skipped there; everywhere else it runs. Any
 * other failure to listen is thrown, never taken for a sandbox.
 */
export const canListen: boolean = await new Promise<boolean>((resolve, reject) => {
  const probe = createServer();
  probe.once("error", (error: NodeJS.ErrnoException) => (error.code === "EPERM" ? resolve(false) : reject(error)));
  probe.listen(0, "127.0.0.1", () => probe.close(() => resolve(true)));
});
