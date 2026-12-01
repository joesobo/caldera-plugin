# Package design

The package uses TypeScript, Node.js, the official split MCP SDK v2, MCP Apps and Zod. npm pins dependencies in a lockfile. Node's test runner covers filesystem and protocol behavior. Biome checks server code and package configuration. The Caldera application builds the React editor and source engine using its existing Vite toolchain.

This follows the [official MCP Apps quickstart](https://apps.extensions.modelcontextprotocol.io/api/documents/quickstart.html) and [TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk), checked November 28, 2026. The prototype needs stdio and an HTML resource; it does not need Express, Docker, a separate frontend server, or a monorepo build framework.

## Ownership

- `src/documents.ts` owns permitted paths, document handles, exclusive locks, guarded writes and bounded receipts.
- `src/server.ts` declares MCP tools and the bundled UI resource.
- `src/core.ts` loads and validates the generated Caldera source engine boundary.
- `src/cli.ts` owns launch, diagnostics and connection shutdown.
- `src/localView.ts` owns document-scoped local browser sessions; `browser/local-view.ts` hosts the standard Apps bridge.
- `src/toolProtocol.ts` shares input validation and result handling between the MCP and local view boundaries.
- `vendor/` contains versioned Caldera build outputs and notices. These are generated, not hand-edited.
- `skills/caldera/` teaches agents to use connected tools and retains the independent snapshot helper.

The editor resource uses the MCP host bridge to save. Embedded clients need no HTTP listener. The optional local browser view adds a scoped loopback host in the same process; its bridge forwards only inspection and full-document commits for that view. Empty network CSP declarations and bundled assets keep normal editor operation local. The host and its model provider have their own data policies.

## Lifecycle ownership

The local viewer has one listener state: idle, starting, listening or closed. Concurrent opens share startup. Closing is permanent and shares one shutdown result; an open interrupted by shutdown cannot return a usable link. A failed startup returns to idle so a later request can retry.

Document writes separate pending operations from retained receipts. Identical requests for a pending operation share its result. Reusing its ID with different input fails. Completed receipts remain bounded, and file-session revisions reject expired retries. A file revision is derived from its session, generation and content hash.

The embedded editor owns its save lifecycle. Save progress and failures determine the displayed status. A save receipt advances the disk baseline while preserving newer local edits. An error during an active save remains visible after that save finishes and blocks further autosave until the user reloads.

## Scope

Start with a directly launched stdio process and explicit file locks. A shared on-demand owner is a later step if multi-client ownership or measured resource costs justify it. There is no process per tool call, hidden browser renderer or login service. Each visible iframe still has its own UI memory.

The prototype edits selected Mermaid source through the existing Caldera engine. The app uses the actual visual surface and its host history. Semantic per-object tools can later reuse the same inspected operation catalog; do not add a separate tool for each diagram kind.

UI/core artifacts share a Caldera source commit. UI styles and new diagram capabilities normally require an artifact rebuild. Changes to the wire contract, save semantics or file identities require coordinated server and editor changes. Keep the public package version separate from the application source version.

## Release boundaries

Compiled editor code is public in this repository. Its application source remains in the Caldera repository. Do not ship source maps, credentials, user files, build caches or development-only environment values. Review the artifact manifest, included notices and package file list before publishing.

A clone installation runs `npm ci` and `npm run build`. A packed npm tarball includes the compiled CLI and vendor resources. Codex and Claude Code marketplace installs bundle the local MCP server with the shared skill and authorize `~/Documents/Caldera` by default. To authorize another folder, register the server explicitly. No npm registry publication or directory approval is implied by a GitHub release.
