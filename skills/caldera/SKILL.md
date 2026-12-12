---

name: caldera
description: Create or edit Mermaid diagram files and Markdown notes with Mermaid blocks, then give the user access to Caldera's visual editor through a snapshot link or file-open workflow. Also create CSS themes for Caldera. Use when the user asks for a Caldera diagram, visual editing of authored Mermaid, or a custom Caldera theme.
---

For theme requests, read [Create a Caldera theme](references/themes.md). Deliver one complete CSS sheet that the user can paste into **Custom theme**. Keep theme work separate from diagram source edits.

Write ordinary Mermaid in `.mmd` files, or fenced Mermaid inside the user's Markdown note. Preserve existing prose and unrelated diagrams. Caldera uses Mermaid as the saved document; do not invent a Caldera JSON format.

The Codex and Claude Code plugins include a local MCP server. It creates and authorizes only `~/Documents/Caldera` by default. Read the server initialization instructions for the exact absolute folder path on the MCP machine; create new diagrams there unless a separately configured server explicitly permits another root. Never assume the current project or home folder is authorized. The plugin needs Node.js 22 or later, with no npm install step.

If Caldera MCP tools are connected, prefer them for local file editing. Call `caldera_open` with an explicit file path and Markdown `blockIndex` when needed. Inspect the returned source and revision. Call `caldera_edit` with the document ID, exact expected revision, replacement Mermaid source and a unique operation ID. Verify its receipt with `caldera_verify`. Reuse an operation ID only for an identical retry. On a conflict, inspect again and reconsider the change; do not force an overwrite. Tool results distinguish saved files from errors. For viewing, use the inline editor where MCP Apps is supported, or call `caldera_view` and return its live local editor link. The browser must run on the MCP machine and the client session must stay open. Ask the user to use Refresh after agent edits, and inspect again after their visual edits. Call `caldera_close` when the user is finished to release the file. Do not claim an inline canvas based only on successful tool calls. Revisions are opaque; copy the latest token rather than computing it from source.

Use the snapshot workflow below when MCP tools are unavailable or the user asks for a shareable independent copy. Do not install or start another server for each diagram. The local MCP setup is documented in the repository's `docs/local-mcp.md`.

For a raw Mermaid file, create an editable snapshot link with the packaged helper:

```sh
node <skill-directory>/scripts/link.mjs path/to/diagram.mmd
```

Resolve `<skill-directory>` from this loaded SKILL.md's location, including when the plugin is installed in a cache. Node.js 22 or later is required. The helper also accepts `-` or no filename for piped UTF-8 source, `--compression none`, and `--base` for an HTTP(S) Caldera installation. It runs locally and prints the URL without opening a browser. Treat the helper as a transport encoder; Caldera validates Mermaid syntax when opening the link. Check source syntax with available project tooling when practical.

Give the user the source file and a clickable Caldera URL. Explain that the URL opens an independent snapshot. Visual edits do not sync back to the original file or this conversation. To bring edits back, have the user save/download the edited source and supply it for further work. Anyone with the link can read its source; follow the user's sharing scope.

For Markdown notes, give the user the intact `.md` file and [Caldera](https://calderacanvas.com). Ask them to use **Open**, choose that file, and select a Mermaid block. Snapshot links cannot carry the full note context. Do not strip prose or silently choose a block to make a link. If the user specifically asks for a snapshot of one block, save that block as a separate `.mmd` file and link that independent copy.

If the helper reports a size limit, keep the file and use the same **Open** workflow. Do not shorten or rewrite a diagram solely to fit a URL. Files still have Caldera's own size and supported-syntax limits. Never present a local filesystem path as a remotely accessible browser URL.

The snapshot helper has no live-tab connection or automatic file synchronization. The local MCP server writes authorized local files and supplies an embedded editor resource. It does not attach to existing hosted Caldera tabs or accounts. Use an existing live-canvas integration when the user explicitly targets an already open Caldera document.
