# Local MCP prototype

> **Work in progress:** Anyone is welcome to use these plugins and the local MCP server. They are under active development and may have bugs or incomplete features. Updates may introduce breaking changes at any time, without notice or backward compatibility. Keep backups of your diagrams and review changes before updating.

The local server opens Mermaid files and Markdown notes, applies guarded diagram changes, and serves the bundled Caldera visual editor to MCP Apps clients. The current prototype uses one stdio process per client connection. It starts through your client and exits when the connection closes. It has no hosted endpoint, login requirement or background browser. `caldera_view` starts a loopback listener in that same process only when you request a live browser editor.

## Install the Codex plugin

Install Node.js 22 or later, then run:

```sh
codex plugin marketplace add joesobo/caldera-plugin
codex plugin add caldera@caldera
```

Start a new Codex session. The plugin starts its bundled stdio server and creates `~/Documents/Caldera` if needed. Only that dedicated folder is authorized by default. The server reports its exact absolute path to the model during initialization. The installed plugin needs no dependency installation or build. Files in your current project are outside this root. For a different folder, use the explicit registration below and disable the plugin server or choose a separate MCP name.

Ask Codex:

> Use $caldera to create architecture.mmd in the authorized Caldera folder, verify the saved file, and give me a live local editor link.

## Install the Claude Code plugin

Install Node.js 22 or later, then run:

```sh
claude plugin marketplace add joesobo/caldera-plugin
claude plugin install caldera@caldera
```

Start a new Claude Code session and check `plugin:caldera:caldera` in `/mcp`. The bundled server creates and authorizes only `~/Documents/Caldera`. Ask Claude to create a diagram there and give you a live local editor link. Keep the Claude Code session open while you edit the diagram in your browser. See the [Claude Code setup](clients.md#claude-code) for update commands.

## Explicit folders or other clients

Install Node.js 22 or later and Git, then run:

```sh
git clone https://github.com/joesobo/caldera-plugin.git
cd caldera-plugin
node runtime/cli.mjs doctor --json
```

Doctor should report `"ok":true`. The repository includes compiled editor artifacts, so you do not need access to Caldera's application source or its development toolchain. Normal operation works offline after installation. Model-visible tool data can still be sent to your AI provider.

### Codex with an explicit folder

From the cloned plugin directory, register a folder you want Caldera to access:

```sh
codex mcp add caldera -- node "$PWD/runtime/cli.mjs" mcp --root "/absolute/path/to/your-project"
```

Use an absolute Node executable path if your desktop client's PATH cannot find Node. Start a new session in your project. Check `codex mcp list`, then ask:

> Use the Caldera MCP tools to create architecture.mmd with a flowchart of this project. Inspect it, edit a label, verify the saved file, and give me a live local editor link.

Use a separate MCP name if you already have a server named `caldera`. To remove this registration, run `codex mcp remove caldera`; this does not delete your diagrams.

### Claude Code with an explicit folder

Run this command to use a different folder. This registration appears as a separate server in `/mcp`.

```sh
claude mcp add --transport stdio caldera -- node "/absolute/path/to/caldera-plugin/runtime/cli.mjs" mcp --root "/absolute/path/to/your-project"
```

### Desktop Apps clients

Use your client's local MCP configuration with this server entry. The surrounding JSON key differs between clients:

```json
{
  "command": "/absolute/path/to/node",
  "args": [
    "/absolute/path/to/caldera-plugin/runtime/cli.mjs",
    "mcp",
    "--root",
    "/absolute/path/to/your-project"
  ]
}
```

For Claude Desktop, this entry belongs under `mcpServers.caldera` in its MCP configuration. Restart the client after changing configuration. Local MCP Apps are documented by Claude Desktop; Caldera-specific installation still needs client testing. Cursor, VS Code and Antigravity App also document Apps support. Their terminal or remote execution surfaces can differ.

Claude Desktop's Code tab can display widgets from a Claude Code plugin even when it cannot forward their tool calls. Other plugin authors have restored widget calls by registering the stdio server in Claude Desktop's own configuration. Caldera's browser link works independently of the widget's tool access. [Claude Code issue #106708](https://github.com/anthropics/claude-code/issues/106708)

ChatGPT desktop local-plugin distribution requires approved partner access. ChatGPT web cannot start this local process. Do not expose the server through a public tunnel to work around that limit.

## Tools and files

- `caldera_open`: open an absolute path under an allowed root. Set `createSource` to create a new file without replacing an existing one. Markdown `blockIndex` is zero-based.
- `caldera_inspect`: read current source, diagram inspection and full-file revision.
- `caldera_edit`: replace the selected Mermaid source using the inspected revision and a unique `operationId`. Surrounding Markdown stays intact.
- `caldera_verify`: read the current disk content and verify a recent save receipt.
- `caldera_view`: get a live local editor link for an open document. It uses the same file and server, with no separate editor process.
- `caldera_close`: close a document and release its lock. Any local view for that document stops working.
- `caldera_commit`: save full-file edits from the embedded app. This is app-only metadata, with the same server authorization and revision checks. The editor first calls this route with `{documentId, checkOnly: true}` to check host access. That request reads the document without writing or creating a save receipt.

A widget opens in read-only mode when its host cannot forward tool calls or declines the save check. You can still pan, zoom, view the source, or use **Export** in the widget header to download a PNG or SVG. The source pane can download the full document. Use `caldera_view` to open the editable local view in a browser.

The visual editor saves changes through the local server and reports pending saves or errors. Agent source replacement requires valid supported diagram source. The app can retain incomplete source drafts. A file can be opened by only one Caldera server owner at a time. The file cap is 1,000,000 UTF-8 bytes; diagram operations also have Caldera's source limits.

Use `node runtime/cli.mjs --version` for the package version and `node runtime/cli.mjs doctor --json` to check installed artifacts. `open`, `status`, and `stop` CLI subcommands are planned; this prototype does not implement them.

## View and continue editing

Ask your agent:

> Open the diagram in the local Caldera editor. I want to adjust it visually, then continue with you.

The agent calls `caldera_view` and returns a clickable link. Open it on the machine running the MCP server. Visual edits save to the same file. Ask the agent to inspect again after your edits; use **Refresh** in the editor after agent changes.

Keep the client session open. The link expires when the document closes, the MCP connection ends, or eight hours pass. A one-shot `codex exec` session ends after its response, so use an interactive client for continued visual work. The link grants access to that document only; do not share it. Browser authentication is local and does not require a Caldera account.

When you finish, ask the agent to close the document. Reopening the same file and block reuses its handle. Up to 64 documents can be open at once. Save receipts are retained within a bounded recent history; an expired receipt requires fresh inspection, not a blind retry.

## Conflicts and recovery

Every write checks an opaque file-session revision and the current disk content. Revisions advance even when an edit returns to earlier text, so an old request cannot become valid again after Undo. If another application changes the file, inspect the current source and apply a revised change. The server never silently forces a stale edit. Atomic file replacement prevents partial writes; unrelated programs can still race a save.

The server creates a sibling `.caldera-lock` file while it owns a document. Graceful shutdown removes its locks. A crash can leave a lock behind. Close the owning client and confirm its recorded process has exited before removing that specific lock. Do not remove a lock while another Caldera process is active on the file. Automatic stale-lock recovery and a shared multi-client owner are future work.

File roots are local to the machine running the server. A remote coding environment does not automatically gain access to files on your laptop. Permit trusted project folders only; this prototype assumes unrelated programs do not maliciously swap directory paths during file operations.

## Current verification

Implementation acceptance results and exact versions are recorded in [extended testing](testing-rounds.md) and the [initial baseline](verification.md). Inline UI support is tracked separately from tool support. The snapshot skill remains usable when the client cannot display MCP Apps.
