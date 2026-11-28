# Caldera agent plugin

Write ordinary Mermaid diagrams or Markdown notes with your agent, then open them in [Caldera's visual editor](https://calderacanvas.com). One shared skill and local helper serve Codex, Claude Code, Antigravity, Cursor, Gemini CLI, and GitHub Copilot.

Requires **Node.js 22 or later**. The helper uses Node built-ins, so plugin users do not need to install npm dependencies. It makes no network requests and requires no account or MCP service. Opening Caldera loads the editor normally; diagram source stays in the URL fragment or the file you select.

## Install

### Codex

```sh
codex plugin marketplace add joesobo/caldera-plugin
codex plugin add caldera@caldera
```

Start a new session and ask Codex to use `$caldera`.

### Claude Code

```sh
claude plugin marketplace add joesobo/caldera-plugin
claude plugin install caldera@caldera
```

Start a new session and use `/caldera:caldera`, or ask Claude to use Caldera.

### Other clients

[Client installation](docs/clients.md) covers Antigravity, Cursor, Gemini CLI, and GitHub Copilot, including manual skill installation. Copy the complete `skills/caldera` directory, including `scripts/`, when installing a standalone skill.

The Codex and Claude Code package was installed with isolated settings during development. Other client instructions follow their official documentation and need runtime verification in those clients. A public repository installation does not require a listing in an official plugin directory.

## Try it

> Use Caldera to diagram this repository's architecture. Save the Mermaid source and give me an Open in Caldera link.

The agent writes a `.mmd` file and generates an editable snapshot link. The snapshot opens an independent copy. Edits in Caldera do not update the original file; save/download the edited source to bring it back to your agent. Anyone holding the link can read its diagram source.

For Markdown notes, the agent preserves the entire `.md` file. Use **Open** in Caldera, choose the file, then select its Mermaid block. Full notes use this file workflow because snapshot links cannot preserve their surrounding text.

## Use the helper directly

Clone this repository, then run from its root:

```sh
node skills/caldera/scripts/link.mjs path/to/diagram.mmd
node skills/caldera/scripts/link.mjs - < path/to/diagram.mmd
node skills/caldera/scripts/link.mjs --compression none path/to/diagram.mmd
node skills/caldera/scripts/link.mjs --base https://calderacanvas.com/ path/to/diagram.mmd
```

The helper prints one URL to stdout. Errors go to stderr with a nonzero exit status and a file-open fallback. Use `--` before a filename that starts with a dash. It preserves UTF-8 source, including BOM, Unicode, comments, whitespace, and CRLF. Caldera checks the Mermaid syntax when the link opens.

Links use Caldera's version 2 snapshot format, with zlib compression when smaller. Limits are 16,000 URL characters, 1,000,000 input/decoded JSON bytes, and a conservative 50,000 source characters. If a diagram is too large, keep the source file and use **Open** in Caldera. The helper rejects Markdown filenames, fences, and headings instead of dropping note context. To link one chosen block, save its exact Mermaid contents as a separate `.mmd` file.

## Development

```sh
npm test
claude plugin validate .
```

The small helper test suite checks source preservation, encoding/compression, and meaningful input failures. Keep it when changing the link format. Platform manifests point to the same skill and helper; there are no separate client implementations.

See [client installation and directory publishing](docs/clients.md) for the supported paths and submission routes. This repository contains only the plugin; Caldera's application source and Git history are separate.
