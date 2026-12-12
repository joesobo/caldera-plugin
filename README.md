<p align="center">
  <a href="https://calderacanvas.com"><img src="assets/caldera-icon.png" width="88" height="88" alt="Caldera"></a>
</p>

<h1 align="center">Caldera</h1>

<p align="center">Create diagrams with your coding agent and edit them visually in Caldera.</p>

<p align="center">
  <a href="#install-caldera">Install</a> · <a href="#create-your-first-diagram">First diagram</a> · <a href="docs/clients.md">All clients</a> · <a href="https://calderacanvas.com">Open Caldera</a>
</p>

> **Work in progress:** Anyone is welcome to use these plugins and the local MCP server. They are under active development and may have bugs or incomplete features. Updates may introduce breaking changes at any time, without notice or backward compatibility. Keep backups of your diagrams and review changes before updating.

Create Mermaid diagrams with your agent and edit them in Caldera. Keep diagrams as ordinary `.mmd` files or Mermaid blocks in Markdown.

**Local MCP prototype:** agents can open and edit files through a local server. Compatible MCP Apps clients can display the bundled Caldera visual editor. In other local coding clients, ask for a live editor link with `caldera_view`. Files stay on your machine; this mode needs no Caldera account or hosted tool endpoint. [Set up local MCP](docs/local-mcp.md).

The **snapshot skill** also remains available. It creates an Open in Caldera link to an independent diagram copy. The shared skill includes this workflow. Both workflows require **Node.js 22 or later** where commands run.

## Install Caldera

Run the commands for your client in a terminal. If a command is unavailable, install or update that client's CLI first.

### Codex

```sh
codex plugin marketplace add joesobo/caldera-plugin
codex plugin add caldera@caldera
```

The Codex plugin includes the local MCP server and shared skill. It creates `~/Documents/Caldera` and permits file access only inside that folder. No npm install or separate MCP registration is needed. Start a new session and ask Codex to use `$caldera`.

### Claude Code

```sh
claude plugin marketplace add joesobo/caldera-plugin
claude plugin install caldera@caldera
```

The Claude Code plugin includes the local MCP server and shared skill. Start a new session and enter `/caldera:caldera`, or ask Claude to use Caldera. Run `/mcp` to check that the server is connected. For updates and file access, see the [Claude Code setup](docs/clients.md#claude-code).

### Other clients

| Client | Installation guide |
| --- | --- |
| Antigravity | [Install from GitHub](docs/clients.md#antigravity) |
| Cursor | [Import the plugin repository](docs/clients.md#cursor) |
| Gemini CLI | [Install the shared skill](docs/clients.md#gemini-cli) |
| GitHub Copilot / VS Code | [Add the skill to your project](docs/clients.md#github-copilot-and-vs-code) |

Codex and Claude Code installation has been tested. The other instructions follow each client's documentation and still need testing in those clients.

## Create your first diagram

Open a project in your agent and send:

> Use Caldera to create a flowchart of this project's main components. Save architecture.mmd in the authorized Caldera folder, verify the save, and give me a live local editor link.

With local MCP connected, the agent saves the Mermaid file and returns a live editor link. Open it on the MCP machine and keep the agent session open while editing. With the snapshot skill alone, the link opens an independent copy.

[Try the example in Caldera](https://calderacanvas.com/#caldera=2.j.eyJ2ZXJzaW9uIjoyLCJzb3VyY2UiOiJmbG93Y2hhcnQgTFJcbiAgICBpZGVhW0Rlc2NyaWJlIHlvdXIgaWRlYV0gLS0-IGFnZW50W1lvdXIgY29kaW5nIGFnZW50XVxuICAgIGFnZW50IC0tPiBmaWxlW01lcm1haWQgZmlsZV1cbiAgICBmaWxlIC0tPiBlZGl0b3JbRWRpdCBpbiBDYWxkZXJhXVxuICAgIGVkaXRvciAtLT4gc2F2ZWRbU2F2ZSB5b3VyIGNoYW5nZXNdXG4ifQ) or view its [Mermaid source](examples/quickstart.mmd). You can also [generate the link yourself](docs/helper.md#try-the-example).

## Create a custom theme

Ask your agent to use Caldera and make a theme from a website, image or design direction. It can produce a complete CSS sheet for the drawing and interface, with light and dark modes. Open **Custom theme** in a compatible Caldera build, name it, paste the sheet and choose **Apply theme**. Share the CSS to reuse it on another device.

> Use Caldera to make a theme inspired by this image. Give me one CSS sheet with light and dark modes. Keep my diagrams unchanged.

The [theme authoring guide](skills/caldera/references/themes.md) and [Field Notes example](skills/caldera/references/field-notes.css) ship with the shared skill. The current Studio theme editor supports this workflow. An earlier bundled editor may need an update before it exposes **Custom theme**. The local MCP diagram tools cannot install themes.

## Keep your edits

A live local editor saves to the same file. Ask the agent to inspect after your visual edits, and use **Refresh** in the editor after agent changes.

A snapshot link opens an independent copy of the diagram. Changes you make in Caldera do not automatically update the original file or your agent's context. Save or download the edited source, then give that file to your agent to continue working.

For a Markdown note with Mermaid blocks, keep the entire `.md` file. Open [Caldera](https://calderacanvas.com), choose **Open**, select the file, and choose the block you want to edit. This preserves the note's surrounding text.

The link helper runs locally. Diagram source is stored in the link's URL fragment; anyone who has the link can read it. Opening the link loads the Caldera website normally.

## Get help

- **The agent cannot find Caldera:** start a new session and use the explicit invocation above. Check the [client guide](docs/clients.md) for your installation method.
- **The helper cannot find Node.js:** install Node.js 22 or later in the environment where the agent runs commands.
- **The diagram is too large for a link:** keep the source file and use **Open** in Caldera. The helper reports the applicable limit.
- **The diagram does not render:** check the Mermaid syntax in the source file. The plugin creates the link; Caldera checks the diagram when it opens.

[Report a problem](https://github.com/joesobo/caldera-plugin/issues) with your client name, the command or prompt you used, and the error message. Include a small diagram that reproduces it when possible.

## Development

Run `npm ci`, then `npm run typecheck`, `npm run lint`, and `npm test`. The suite covers guarded file writes, protocol lifecycle, and snapshot links. The [maintainer guide](docs/maintainers.md) explains the editor artifacts and release checks.

[Helper reference](docs/helper.md) · [Maintainer guide](docs/maintainers.md) · [MIT license](LICENSE)
