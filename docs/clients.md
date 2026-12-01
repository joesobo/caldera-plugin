# Install Caldera in your agent

> **Work in progress:** Anyone is welcome to use these plugins and the local MCP server. They are under active development and may have bugs or incomplete features. Updates may introduce breaking changes at any time, without notice or backward compatibility. Keep backups of your diagrams and review changes before updating.

Choose your client below. You need that client installed and **Node.js 22 or later** in the environment where it runs commands. Check Node with `node --version` in a terminal.

The Codex and Claude Code plugins include the local MCP server and shared skill. Both create and authorize only `~/Documents/Caldera`. For custom folders or other clients, see the [local MCP setup](local-mcp.md).

All installation methods below use the same Caldera skill. Codex and Claude Code installation has been tested. The other methods follow official client documentation and still need testing in those clients.

## Codex

Run in your terminal:

```sh
codex plugin marketplace add joesobo/caldera-plugin
codex plugin add caldera@caldera
```

The plugin includes a self-contained server, so no `npm ci`, build, or `codex mcp add` step is needed. Node.js 22 or later must be available to Codex. Start a new Codex session in your project and send:

> Use $caldera to create a flowchart of this project's main components. Save architecture.mmd in the authorized Caldera folder, verify the save, and give me a live local editor link.

Run `codex plugin list` in your terminal to check that `caldera@caldera` is installed and enabled. See the [Codex plugin documentation](https://developers.openai.com/plugins/build/plugins) for client configuration.

## Claude Code

Run in your terminal:

```sh
claude plugin marketplace add joesobo/caldera-plugin
claude plugin install caldera@caldera
```

Node.js 22 or later must be on Claude Code's PATH. The plugin starts its bundled server automatically. Start a new session and run `/mcp` to check that `plugin:caldera:caldera` is connected. Then enter:

```text
/caldera:caldera Create a flowchart of this project. Save architecture.mmd in the authorized Caldera folder, verify the save, and give me a live local editor link.
```

If you already installed Caldera, refresh the marketplace and update the plugin before restarting Claude Code:

```sh
claude plugin marketplace update caldera
claude plugin update caldera@caldera
```

If you registered Caldera through `claude mcp add`, that server appears separately in `/mcp`. Use the entry for the folder you want to edit. See [Claude Code plugins](https://code.claude.com/docs/en/plugins/overview) for installation settings.

## Antigravity

If you use the Antigravity CLI, run in your terminal:

```sh
agy plugin install https://github.com/joesobo/caldera-plugin
```

Start a new session and ask the agent to use Caldera. This repository includes an Antigravity manifest. For an installation through skill files, follow [manual installation](#manual-installation) with `.agents/skills` as your project's skills folder.

Official docs: [plugins](https://antigravity.google/docs/plugins/) · [skill locations](https://antigravity.google/docs/skills).

## Cursor

1. Open **Customize** in Cursor.
2. Choose **From GitHub Repository** and enter `https://github.com/joesobo/caldera-plugin`.
3. Install **Caldera** from the imported marketplace.
4. Start a new agent session and ask it to use Caldera.

GitHub marketplace import can depend on your plan and administrator permissions. If it is unavailable, follow [manual installation](#manual-installation) with `.cursor/skills` as your project's skills folder. Personal local skills require Cursor's separate sync setting to reach Cloud Agents.

Official docs: [plugins](https://cursor.com/docs/plugins) · [skills](https://cursor.com/docs/skills).

## Gemini CLI

Run in your terminal:

```sh
gemini skills install https://github.com/joesobo/caldera-plugin
```

Review the installation prompt. Start a new session, or enter `/skills reload` in your current Gemini session, then ask it to use Caldera. You can also follow [manual installation](#manual-installation) with `.gemini/skills` as your project's skills folder.

Official docs: [managing skills](https://geminicli.com/docs/cli/using-agent-skills/).

## GitHub Copilot and VS Code

Follow [manual installation](#manual-installation) with `.github/skills` as your project's skills folder. Open the project in VS Code, start a Copilot agent session, and ask it to use Caldera. The agent needs permission to run the local helper.

For a personal Copilot skill available across local projects, copy the complete skill to `~/.copilot/skills/caldera` instead.

Official docs: [VS Code agent skills](https://code.visualstudio.com/docs/agent-customization/agent-skills).

## Manual installation

This method copies the Caldera skill into a project. It needs Git and Node.js. Copy the **entire** `skills/caldera` folder so the link helper is included.

First, clone this repository somewhere outside your project:

```sh
git clone https://github.com/joesobo/caldera-plugin.git
cd caldera-plugin
```

Choose the skills folder for your client:

| Client | Folder inside your project |
| --- | --- |
| Antigravity | `.agents/skills` |
| Cursor | `.cursor/skills` |
| Gemini CLI | `.gemini/skills` |
| GitHub Copilot / VS Code | `.github/skills` |

If a `caldera` folder already exists there, check your changes before replacing it. Use one of the following examples from the cloned repository's root. Replace the project path and skills folder with your own values.

### macOS or Linux

This example installs for Antigravity:

```sh
project_dir="/absolute/path/to/your-project"
mkdir -p "$project_dir/.agents/skills"
cp -R skills/caldera "$project_dir/.agents/skills/caldera"
```

### Windows PowerShell

This example installs for Copilot:

```powershell
$projectDir = "C:\path\to\your-project"
New-Item -ItemType Directory -Force "$projectDir\.github\skills"
Copy-Item -Recurse "skills\caldera" "$projectDir\.github\skills\caldera"
```

Start a new agent session in that project and ask it to use Caldera. Manual copies do not update automatically. To update, pull this repository and replace the installed folder after checking for your own changes. To remove a manual installation, delete only the installed `caldera` skill folder.

## Check the result

Ask your agent:

> Use Caldera to create a flowchart showing a user signing in. Save it as sign-in.mmd and give me an Open in Caldera link.

You should receive a Mermaid file and an editor link. Open the link to edit an independent copy. To continue with those edits in your agent, save or download the edited source from Caldera and give the file to the agent.

If the agent cannot find the skill, start a new session and check the installed folder contains both `SKILL.md` and `scripts/link.mjs`. If a command fails, include its error text and your client name in a [GitHub issue](https://github.com/joesobo/caldera-plugin/issues).
