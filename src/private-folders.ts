/**
 * The private list of constitution VIS-S4, which is its single written copy.
 * The kit's own tests fail if this drifts from it. It lives in a file of its
 * own so that code which must never open a private folder can name the list
 * without loading the test suite that also holds domains to it.
 */
export const PRIVATE_FOLDERS = [
  "evidence",
  "raw-evidence",
  "sessions",
  "reports",
  "review-queue",
  "audit",
  "profiles",
  "data",
  "logs",
  "knowledge",
] as const;
