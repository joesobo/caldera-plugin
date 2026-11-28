# Maintainer guide

This repository distributes the local MCP package, compiled Caldera editor artifacts, and a shared snapshot skill. Client manifests point to `skills/caldera`; explicit MCP configuration grants access to selected folders.

## Check a change

```sh
npm ci
npm run typecheck
npm run lint
npm test
npx playwright install chromium
npm run test:editor
npm run test:view
node dist/cli.js doctor --json
npm pack --dry-run
claude plugin validate .
```

Claude validation requires the Claude Code CLI. The package tests cover persistence, path restrictions, stale writes, receipts, protocol compatibility, process shutdown and snapshot links. Current integration evidence is in [extended testing](testing-rounds.md); [verification](verification.md) records the initial baseline. Test the packed install and each affected client when changing installation or protocol behavior.

## Update the editor

Build from a clean, committed Caldera application checkout:

```sh
npm run build:mcp
```

Then, from this public repository:

```sh
node scripts/import-editor.mjs /absolute/path/to/caldera/.caldera/mcp-app
npm test
npm run test:editor
npm run test:view
node dist/cli.js doctor --json
```

The import verifies hashes and refuses a dirty source build. It copies the editor, source engine and notices together. Review `vendor/metadata.json` and the package file list. Do not hand-edit generated assets or publish source maps, credentials, personal diagrams or private build caches. Re-run embedded editor acceptance after importing.

## Version and release

Keep package and client manifest versions aligned. Commit the lockfile and compiled vendor assets. Build before packing; the tarball contains `dist/` and vendor assets without needing the private source checkout. The current installation is a repository clone plus npm setup. Do not tell users an npm registry name is available before publishing and verifying it.

Use the host or package manager's update mechanism. Existing sessions keep their loaded version until restarted. Do not replace a dirty editor mid-session. Keep the previous package available for rollback. The [architecture note](architecture.md) describes component ownership and deferred shared-service work.

## Official directory listings

Users can install from this public repository before it appears in an official directory. The Antigravity partner intake was submitted on November 28, 2026 and is awaiting review. OpenAI, Claude, and Cursor submissions are not yet complete. Submission does not mean approval or a published listing.

| Directory | Submission route |
| --- | --- |
| ChatGPT and Codex | One shared OpenAI listing. Follow the [submission flow](https://developers.openai.com/plugins/deploy/submission) and publish under a verified developer identity. |
| Claude | Submit the GitHub repository through the [Claude developer portal](https://claude.ai/directory/manage). See [publishing guidance](https://code.claude.com/docs/en/plugins/publish) for directory and marketplace options. |
| Cursor | Submit the public repository at [Cursor Marketplace publishing](https://cursor.com/marketplace/publish). |
| Antigravity | Follow the intake linked from [Antigravity publishing guidance](https://antigravity.google/docs/build-plugins/#publish-to-the-antigravity-marketplace). |

The snapshot skill and optional local MCP server run locally, so a listing must accurately identify the client surfaces and installation path. This release needs no hosted MCP endpoint. OpenAI currently does not support adding an MCP server to an existing skills-only listing; check its current submission requirements before expanding that integration.
