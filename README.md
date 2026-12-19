# @alanos/domain-kit

Shared wire and plumbing for Alan OS domain repositories. A domain is a standalone repository that serves durable personal knowledge through MCP under the Alan OS constitution; this kit removes the machinery every such repository used to copy by hand, and nothing else.

## Modules

- `createMcpServer` / `serveMcpStdio` / `connectMcpServer`: the MCP server bootstrap, on the TypeScript SDK v2 (`@modelcontextprotocol/server`, protocol 2026-07-28). `serveMcpStdio` is the stdio entrypoint and serves both 2025-era clients and 2026-07-28 clients from one factory; `connectMcpServer` serves 2025-era clients over any transport (tests use it with an in-memory pair). Structured rejections are flagged as errors without losing their shape, no-argument tools are registered without an input schema, and `acceptMissingArguments` fills in an absent `arguments` field at the wire so a tool whose inputs are all optional is callable with none.
- `emitManifest`: the manifest emitter engine. Capabilities are derived from the running tool registry, never copied beside it; `--check` fails when the committed manifest is not what the code would emit. A read that can return text someone else wrote declares the kinds in `outsideText` (`OUTSIDE_TEXT_KINDS`, constitution MAN-S27); the engine publishes them and refuses them on an action or for a kind the manifest schema does not name. The manifest body is the domain's own and arrives as a parameter.
- `createDomainGit`: the EV-14 commit engine. Every write commits exactly the paths it wrote, in the same act; a commit that cannot be made never fails the action and is reported instead. Includes `list_changes` and `commit_pending` for the owner's application, and, for a domain that declares `captured` paths, the at-least-daily rhythm for content captured without an act of the owner (`capturedState`, `commitCaptured`, `commitCapturedIfDue`). Pushing is always the owner's act.
- `improvement`: the shapes, schemas and pure functions of the domain improvement standard (`list_pending`, `list_updates`, `list_insights`, `get_insight_report`, `transition_insight`), parameterized by the domain's id and threshold. The watch list and threshold are the domain's own.
- `formatFor` / `writeFormatted`: the one formatted writer. Text the kit writes into a domain goes through that repository's own Prettier config, so it is what `pnpm format` would leave. Files its `.prettierignore` or `.gitignore` names, files Prettier has no parser for, and every file when Prettier is not installed are written exactly as given. The manifest engine, `transition_insight` and `createDomain` all write through it.
- `composeStatus`: the status standard's response shape.
- `ownerPreferences` / `preferencesBlock`: the owner's standing preferences for a domain's model prompts (Alan OS steering standard, rule 1), so no prompt keeps its own copy of how to write for him. The orchestrator keeps the last preferences it read and names that copy in `ALANOS_OWNER_PREFERENCES_FILE` for every domain process it starts; the domain hands the kit its environment (`ownerPreferences({ env: process.env })`) or a path, at the edge where a run starts. The answer holds only what he checked, no draft, within 2,000 characters of titles, with the time they were read and the block every prompt gets in the same words; with no copy the block is empty and `gap` says why, and it never throws. A domain that holds the preferences itself passes its own to `preferencesBlock`.
- `appendAuditRecord` / `readAuditLog`: the append-only action log with request-id replay.
- `@alanos/domain-kit/testing`: `sandboxConformance`, the executor sandbox test suite, `codeConformance`, the code standard's, and `steeringConformance`, which fails when a source line restates one of the owner's writing rules (`RESTATED_RULES`; comment lines are not read, and the runtime keeps the same list for its own prompts; switch it on once the domain's prompts take `ownerPreferences`). Call each from one test file; the deny lists stay in the domain's own `.claude/settings.json`, and what a repository still owes the code standard stays in its own baseline file.
- `@alanos/domain-kit/code` and the `alanos-check-code` command: the federation's code standard as a check (Alan OS `docs/02-standards/code.md`). A code file stays under its ceiling (800 lines of source, 1,200 of tests) and, where the baseline names a layout, imports point inward. A repository adopts once (`--adopt`, with `--layout domain` for a domain), which writes what it owes into the baseline file it names; from then on new debt fails, a file the baseline holds may only shrink, and `--lower` brings the baseline down and never up. Git is the baseline's memory: a baseline git has ever held is never adopted again, an entry added or a number raised since it was last committed fails, and an entry follows its file only through a rename git itself sees. The baseline file lives inside the repository. It judges the files git tracks (for a repository git holds nothing of yet, what it would track) and never opens a private folder or follows a link. The ceilings are the federation's; the baseline, its test prefixes and the files it names as data are the repository's. Not part of the main entry: nothing that serves a domain loads it, and it reads imports with the repository's own `typescript`.
- `tsconfig.base.json`: the shared compiler options, via `"extends": "@alanos/domain-kit/tsconfig.base.json"`. Strict, with unchecked index access, exact optional properties, unused locals and parameters, implicit overrides and switch fallthrough all refused.
- `createDomain` and the `alanos-create-domain` command: a new domain repository from its approved charter, from the template in `templates/domain`. It is callable from its first commit (the status read, the improvement reads, `transition_insight`, `commit_pending`) and holds no evidence or knowledge. It writes only into a folder that does not exist yet and never runs git, a package manager or the network. Its files are formatted through the new repository's own Prettier config; the caller installs, emits the manifest and commits.

## How a domain consumes it

A pinned git dependency, one tag per release:

```json
"dependencies": {
  "@alanos/domain-kit": "github:mortoni/alanos-domain-kit#v0.1.0"
}
```

Each domain pins its own version and upgrades on its own schedule. The lockfile resolves the tag to a commit, so builds are reproducible.

The main entry, which serves a domain, needs `@modelcontextprotocol/server` and `zod` in the repository's own dependencies; the template lists both. They are optional peers, so a repository that only uses `@alanos/domain-kit/code` or `@alanos/domain-kit/testing` (the console, the runtime) installs neither. `tests/peers.test.ts` holds those two entries to never reaching them.

## What stays in the domain

The tool registry and every capability's name, description and handler; every schema and policy; entity types and the manifest body; the contract floor and its rationale; knowledge validation rules; the improvement watch list and threshold; the sandbox deny lists; and every test of domain behavior. See CONSTITUTION.md: the kit is a library a domain calls, never a framework that owns it.

## Versioning

Semver. Each release's notes state the Alan OS constitution version and standards it was written against. A kit upgrade never forces a domain's declared floor to move.

A release is a tag. The autopilot's kit bump takes it to the domains it is opened to (the runtime's `config/autopilot.json` `domains`); the other repositories that pin the kit move by hand: the console, the runtime, the outsider, docs, AlanOS, the eufylife reader, and the domains the autopilot is not opened to (Work, Patterns and Security on 10 Dec 2026).
