---

name: caldera
description: Create or edit Mermaid diagram files and Markdown notes with Mermaid blocks, then give the user access to Caldera's visual editor through a snapshot link or file-open workflow. Use when the user asks for a Caldera diagram or visual editing of authored Mermaid.
---

Write ordinary Mermaid in `.mmd` files, or fenced Mermaid inside the user's Markdown note. Preserve existing prose and unrelated diagrams. Caldera uses Mermaid as the saved document; do not invent a Caldera JSON format.

For a raw Mermaid file, create an editable snapshot link with the packaged helper:

```sh
node <skill-directory>/scripts/link.mjs path/to/diagram.mmd
```

Resolve `<skill-directory>` from this loaded SKILL.md's location, including when the plugin is installed in a cache. Node.js 22 or later is required. The helper also accepts `-` or no filename for piped UTF-8 source, `--compression none`, and `--base` for an HTTP(S) Caldera installation. It runs locally and prints the URL without opening a browser. Treat the helper as a transport encoder; Caldera validates Mermaid syntax when opening the link. Check source syntax with available project tooling when practical.

Give the user the source file and a clickable Caldera URL. Explain that the URL opens an independent snapshot. Visual edits do not sync back to the original file or this conversation. To bring edits back, have the user save/download the edited source and supply it for further work. Anyone with the link can read its source; follow the user's sharing scope.

For Markdown notes, give the user the intact `.md` file and [Caldera](https://calderacanvas.com). Ask them to use **Open**, choose that file, and select a Mermaid block. Snapshot links cannot carry the full note context. Do not strip prose or silently choose a block to make a link. If the user specifically asks for a snapshot of one block, save that block as a separate `.mmd` file and link that independent copy.

If the helper reports a size limit, keep the file and use the same **Open** workflow. Do not shorten or rewrite a diagram solely to fit a URL. Files still have Caldera's own size and supported-syntax limits. Never present a local filesystem path as a remotely accessible browser URL.

This plugin supplies source authoring and snapshot handoff. It has no live-tab connection, MCP service, account access, or automatic file synchronization. Use an existing live-canvas integration when the user explicitly requests edits to an already open Caldera document.
