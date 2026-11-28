# Maintainer guide

This repository distributes one Caldera skill and a local link helper. Client manifests point to the shared `skills/caldera` directory.

## Check a change

From the repository root:

```sh
npm test
claude plugin validate .
```

The test suite covers source preservation, deterministic compression, and meaningful input failures. Claude validation requires the Claude Code CLI. Recheck installation in each affected client when changing a manifest or installation guide.

Codex and Claude Code installation has been tested with isolated settings. Antigravity, Cursor, Gemini CLI, and Copilot instructions have been checked against their official documentation, but need runtime verification. Keep that distinction visible until those checks are complete.

## Official directory listings

Users can install from this public repository before it appears in an official directory. The Antigravity partner intake was submitted on November 28, 2026 and is awaiting review. OpenAI, Claude, and Cursor submissions are not yet complete. Submission does not mean approval or a published listing.

| Directory | Submission route |
| --- | --- |
| ChatGPT and Codex | One shared OpenAI listing. Follow the [submission flow](https://developers.openai.com/plugins/deploy/submission) and publish under a verified developer identity. |
| Claude | Submit the GitHub repository through the [Claude developer portal](https://claude.ai/directory/manage). See [publishing guidance](https://code.claude.com/docs/en/plugins/publish) for directory and marketplace options. |
| Cursor | Submit the public repository at [Cursor Marketplace publishing](https://cursor.com/marketplace/publish). |
| Antigravity | Follow the intake linked from [Antigravity publishing guidance](https://antigravity.google/docs/build-plugins/#publish-to-the-antigravity-marketplace). |

The plugin runs a local script, so a listing must accurately identify the client surfaces that can execute it. This release needs no hosted MCP endpoint. OpenAI currently does not support adding an MCP server to an existing skills-only listing; check its current submission requirements before expanding that integration.
