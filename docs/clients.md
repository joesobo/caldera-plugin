# Client installation

All clients use the same `skills/caldera` directory and need Node.js 22 or later to run its helper. Installation and discovery vary by client. Codex and Claude Code installation was checked in isolated settings; the other routes below are based on official documentation and have not been runtime-tested here. Documentation checked November 28, 2026.

## Antigravity

Antigravity supports GitHub plugin installation:

```sh
agy plugin install https://github.com/joesobo/caldera-plugin
```

This repository supplies `.antigravity-plugin/plugin.json` for Antigravity and shares the root `skills/` directory. Restart the client or reload skills, then invoke `/caldera` or ask the agent to use Caldera. [Plugin documentation](https://antigravity.google/docs/plugins/) · [Plugin authoring](https://antigravity.google/docs/build-plugins/)

For manual installation in Antigravity App, CLI, or IDE, copy `skills/caldera` to `<your-project>/.agents/skills/caldera`. For all local workspaces, copy it to `~/.gemini/config/skills/caldera`. Copy the entire folder, including its script. [Skill locations](https://antigravity.google/docs/skills)

## Cursor

In **Customize**, choose **From GitHub Repository** and enter `https://github.com/joesobo/caldera-plugin`. The repository includes `.cursor-plugin/marketplace.json` and a Cursor manifest. Install Caldera from the imported marketplace. Team marketplace imports depend on your plan and administrator permissions. [Plugins](https://cursor.com/docs/plugins) · [Manifest reference](https://prod.cursor.com/docs/reference/plugins)

For manual local skill installation, copy `skills/caldera` to `<your-project>/.cursor/skills/caldera` or `~/.cursor/skills/caldera`. Restart Cursor and find `caldera` in the slash menu. A local user skill needs Cursor's separate sync setting to reach Cloud Agents. [Skills](https://cursor.com/docs/skills)

## Gemini CLI

Install the skill from the public repository:

```sh
gemini skills install https://github.com/joesobo/caldera-plugin
```

Review the installation prompt, then run `/skills reload` in an existing session. For a manual project installation, copy `skills/caldera` to `<your-project>/.gemini/skills/caldera`, including `scripts/`. [Managing skills](https://geminicli.com/docs/cli/using-agent-skills/)

## GitHub Copilot and VS Code

Copy the complete `skills/caldera` folder to `<your-project>/.github/skills/caldera`. For a personal Copilot skill, use `~/.copilot/skills/caldera`. Start an agent session and ask it to use Caldera. The agent must be able to run Node.js in its execution environment. [VS Code skill locations](https://code.visualstudio.com/docs/agent-customization/agent-skills)

## Manual copy example

After cloning this repository, run this example from its root. Replace `/absolute/path/to/your-project` with your project and use the client-specific skills parent from above. Check for an existing Caldera skill before copying, so you can preserve or update it intentionally.

```sh
mkdir -p /absolute/path/to/your-project/.agents/skills
cp -R skills/caldera /absolute/path/to/your-project/.agents/skills/caldera
```

Manual copies do not update automatically. To update, pull this repository and replace the installed skill after checking for your own changes.

## Official directory listings

GitHub installation and manual skill installation work independently of official directory approval. This repository has not been submitted to these directories.

| Directory | Submission route |
| --- | --- |
| ChatGPT and Codex | One shared OpenAI listing. Upload a plugin ZIP through the [OpenAI submission flow](https://developers.openai.com/plugins/deploy/submission); publishing requires a verified developer identity. |
| Claude | The [Claude developer portal](https://claude.ai/directory/manage) handles directory submissions. Anthropic's `claude-plugins-official` marketplace has a separate partner process. See [publishing guidance](https://code.claude.com/docs/en/plugins/publish). |
| Cursor | Submit the public repository at [Cursor Marketplace publishing](https://cursor.com/marketplace/publish) after local checks. |
| Antigravity | Follow the partner intake linked from [Antigravity's publishing guidance](https://antigravity.google/docs/build-plugins/#publish-to-the-antigravity-marketplace). The listing needs additional presentation assets and review. |

A directory listing can improve discovery after the package is tested. This skill uses a local script and browser link, so directory reviewers must assess the client surfaces that can execute it. No hosted MCP endpoint is needed for this release.
