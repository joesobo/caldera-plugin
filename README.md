<p align="center">
  <a href="https://calderacanvas.com"><img src="assets/caldera-icon.png" width="88" height="88" alt="Caldera"></a>
</p>

<h1 align="center">Caldera</h1>

<p align="center">Create diagrams with your coding agent and edit them visually in Caldera.</p>

<p align="center">
  <a href="#install">Install</a> · <a href="#create-your-first-diagram">First diagram</a> · <a href="docs/clients.md">All clients</a> · <a href="https://calderacanvas.com">Open Caldera</a>
</p>

Ask your agent for a flowchart, a sequence diagram, or a map of your codebase. It saves a Mermaid file and gives you a link to open the diagram in [Caldera's visual editor](https://calderacanvas.com). Mermaid stores diagrams as text, so you can keep the source with your project.

You need **Node.js 22 or later** where your agent runs commands. [Download Node.js](https://nodejs.org/en/download) if needed, then check `node --version` in your terminal. Caldera requires no account for this workflow, and the plugin needs no API key, npm dependencies, or MCP server.

## Install

Run the commands for your client in a terminal. If a command is unavailable, install or update that client's CLI first.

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

Start a new session and enter `/caldera:caldera`, or ask Claude to use Caldera.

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

> Use Caldera to create a flowchart of this project's main components. Save it as architecture.mmd and give me an Open in Caldera link.

The agent should return a Mermaid file and a clickable **Open in Caldera** link. Open the link to view and edit the diagram.

[Try the example in Caldera](https://calderacanvas.com/#caldera=2.j.eyJ2ZXJzaW9uIjoyLCJzb3VyY2UiOiJmbG93Y2hhcnQgTFJcbiAgICBpZGVhW0Rlc2NyaWJlIHlvdXIgaWRlYV0gLS0-IGFnZW50W1lvdXIgY29kaW5nIGFnZW50XVxuICAgIGFnZW50IC0tPiBmaWxlW01lcm1haWQgZmlsZV1cbiAgICBmaWxlIC0tPiBlZGl0b3JbRWRpdCBpbiBDYWxkZXJhXVxuICAgIGVkaXRvciAtLT4gc2F2ZWRbU2F2ZSB5b3VyIGNoYW5nZXNdXG4ifQ) or view its [Mermaid source](examples/quickstart.mmd). You can also [generate the link yourself](docs/helper.md#try-the-example).

## Keep your edits

A link opens an independent copy of the diagram. Changes you make in Caldera do not automatically update the original file or your agent's context. Save or download the edited source, then give that file to your agent to continue working.

For a Markdown note with Mermaid blocks, keep the entire `.md` file. Open [Caldera](https://calderacanvas.com), choose **Open**, select the file, and choose the block you want to edit. This preserves the note's surrounding text.

The link helper runs locally. Diagram source is stored in the link's URL fragment; anyone who has the link can read it. Opening the link loads the Caldera website normally.

## Get help

- **The agent cannot find Caldera:** start a new session and use the explicit invocation above. Check the [client guide](docs/clients.md) for your installation method.
- **The helper cannot find Node.js:** install Node.js 22 or later in the environment where the agent runs commands.
- **The diagram is too large for a link:** keep the source file and use **Open** in Caldera. The helper reports the applicable limit.
- **The diagram does not render:** check the Mermaid syntax in the source file. The plugin creates the link; Caldera checks the diagram when it opens.

[Report a problem](https://github.com/joesobo/caldera-plugin/issues) with your client name, the command or prompt you used, and the error message. Include a small diagram that reproduces it when possible.

## Development

Run `npm test` to check source preservation, compression, and input errors. Run `claude plugin validate .` if the Claude CLI is installed. Plugin users do not need to run these commands.

[Helper reference](docs/helper.md) · [Maintainer guide](docs/maintainers.md) · [MIT license](LICENSE)
