# Initial prototype verification (0.2.0)

This is the historical 0.2.0 baseline. See [extended testing](testing-rounds.md) for 0.3.0 changes and current limits.

Verified November 28, 2026 on macOS arm64. These results describe the local prototype, not directory approval or universal client support.

## Codex

Codex CLI **0.172.0** completed a real model-driven stdio test with the installed ChatGPT authentication. A temporary fixture folder was the only permitted root. Per-server tool approval was supplied for that invocation; existing user configuration was not changed.

The agent called `caldera_open`, `caldera_inspect`, `caldera_edit`, and `caldera_verify`. It changed a flowchart label in a Markdown note, verified its receipt, attempted a second change with the old revision, received `STALE_REVISION`, and inspected the current document. Independent disk checks confirmed the intended label, surrounding prose and CRLF preservation. The server released its file lock on exit.

The initial noninteractive run refused the tool because the test combined required MCP approval with a policy that could not prompt. The successful run explicitly approved only this configured test server. Normal interactive users can approve tools through Codex. This test proves tool execution, not inline editor rendering in Codex.

## Embedded editor and actual disk writes

`npm run test:editor` uses the official MCP Apps `AppBridge`, a sandboxed iframe with `allow-scripts`, the bundled Caldera editor, the real stdio server, and a temporary Markdown file. It covers:

- Double-click a canvas label, type a new value, and commit with Enter.
- Save through `caldera_commit` and verify the resulting file.
- Undo to the exact original Markdown, then Redo to the edited content.
- Apply an agent-side tool edit and use Refresh to show it in the canvas.
- Retain surrounding Markdown and CRLF separators.
- Observe zero browser network requests and no page errors.

Three app commits reached the real file. This is protocol/browser integration evidence. It does not certify the UI inside Codex, ChatGPT, Claude Desktop, Cursor, VS Code or Antigravity. Those client renderers remain separate acceptance checks.

## Package checks

The package suite has 24 tests covering real-core Markdown edits, artifact hashes, stale writes, receipt verification, invalid data, bounded ownership, path/symlink escapes, exclusive locks, interrupted conditions, older MCP initialization and EOF shutdown. Build, strict type checks, lint and Claude plugin validation pass. Node 22 compatibility is tested separately from the development machine's Node 26.7.0.

A packed tarball was installed in an independent folder without development dependencies. Its CLI ran from outside the package directory and found its bundled resources. Doctor also rejected an intentionally altered editor artifact; the fixture was restored afterward. The packed package is about 2.2 MB compressed; the editor is about 4.7 MB uncompressed. `vendor/metadata.json` records exact sizes, hashes and source provenance.

The private application implementation passed its 4,890-test suite, lint, types, standard build and source-artifact checks using the application's required Node 26.13.0/npm 12.2.1. Application CI was blocked by account billing. These are separate checks from this public package.

## Resource observation

A single local measurement on macOS arm64 / Node 26.7.0 recorded 118 ms to establish the SDK connection. Server RSS was about 75 MiB after startup, 98 MiB after loading the source engine, and 156 MiB immediately after returning the HTML resource. The process exited after client shutdown. This measures one run, including temporary serialization allocations; it is not a steady-state memory budget or a cross-platform benchmark. Host iframe memory was not measured.

Normal operation starts one Node process per MCP connection, with no browser subprocess. A shared owner is deferred. Multiple clients can therefore consume multiple server allocations; an exclusive lock prevents them from writing the same file concurrently.

## Limits to retain in release notes

- Inline Codex rendering and ChatGPT local publication are unverified/gated.
- Use explicit Refresh after agent changes if the host does not deliver a fresh tool result to the existing view.
- Unsaved iframe drafts can be lost if the host destroys the view before saving. Conflict state retains text while that view remains open.
- Crashes can leave lock files requiring deliberate recovery.
- No shared service, simultaneous writable views, browser fallback command, or headless image export yet.
- Session limits are 64 document handles and 256 operation IDs; restart the client session after reaching a limit.
- External programs can still race an atomic file replacement. Trusted project directories are required.
- Windows/Linux CI is configured; local macOS results do not establish those platform results.
