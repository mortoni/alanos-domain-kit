# AGENTS.md

Instructions for any agent working on **__REPO_NAME__**, an Alan OS domain, whatever the
harness (Claude Code, Codex or another). This file points to where things are; it does not
repeat them.

## What this is

__PURPOSE__

Its charter is `charter.json`. Its brief is [docs/00-brief.md](docs/00-brief.md).

## The law

[CONSTITUTION.md](CONSTITUTION.md) binds, under the Alan OS constitution in
`AlanOS/constitution/`. Read it before you change what the domain does. Nothing here or in
a skill overrides it.

## You may not read

Every private folder on the constitution's VIS-S4 list (`evidence/`, `knowledge/`,
`audit/`, `review-queue/`, `data/` and the rest) is refused by `.claude/settings.json`.
Do not work around the refusal. Tests build their own data. If a task seems to need the real records,
stop and ask the owner.

## How code is written

The code standard is `AlanOS/docs/02-standards/code.md`. `pnpm check` holds it through
`tests/code-standard.test.ts`; what this repository still owes it is in `code-baseline.json`.

Each MCP tool is a file of its own in `src/mcp/tools/`, named after the tool (`get_status`
in `get-status.ts`, exported as `getStatusTool`); `src/mcp/tools.ts` lists them in order, and
what tools share is in `src/mcp/tools/shared.ts`. A new tool is a new file, plus its import
and its entry in the list; `tests/mcp-tools.test.ts` holds it.

The autopilot's closed check runs the tests on the code alone, in a sandbox that refuses any
listener. A test of a committed file that is not code (a record, a workflow, an image's
files) skips with `skipUnlessCommitted` from `tests/support/committed.ts`, never returns early;
a test that needs a real server skips with `canListen` from `tests/support/listening.ts`.

## Before you finish

`pnpm check` must pass. If you changed a tool, run `pnpm emit:manifest` and commit the
manifest with the code. Never push: pushes are the owner's.

## Standalone Codex

For desktop edits in this federation outside managed Work and insight threads,
read the workspace root `AGENTS.md` (source in `AlanOS/workspace/AGENTS.md`).
Follow its preflight and task worktree rules. If unavailable, stay read-only.
