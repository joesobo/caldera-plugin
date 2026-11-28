# Codex local MCP submission checks

Caldera is a work in progress. Anyone can use the public plugin, and updates may introduce breaking changes. The local MCP runs on the user's computer and includes the visual editor. It requires Node.js 22 or later and no Caldera account.

## Reviewer setup

Install the plugin package in a client that supports local stdio MCP. Start a new local thread. Allow the Caldera tools when prompted. The bundled server uses `~/Documents/Caldera` as its file root and reports the absolute path in its initialization instructions. Keep the thread open while using a live editor link. Open that link on the same computer.

The snapshot skill remains available when local MCP tools are unavailable. Snapshot links open independent copies. The tests below require the local MCP tools.

## Positive cases

1. Ask the agent to create `sign-in.mmd` under Caldera's allowed root with a flowchart for opening an app, signing in and seeing a dashboard. The agent should save it through `caldera_open`, inspect the diagram and return the file path.
2. Ask it to rename the sign-in step to “Verify account” and verify the save. The agent should inspect the current revision, edit through `caldera_edit`, and verify the returned receipt with `caldera_verify`.
3. Ask for a live editor link. Open the `caldera_view` link, rename a node, commit with Enter and use Undo and Redo. The file should reflect each completed save. Ask the agent to inspect again and report the visual edit.
4. Ask for a Markdown note with a flowchart and a sequence diagram plus prose between them. Open the note through Caldera, switch diagrams and edit the sequence message. Both diagrams and the surrounding prose should remain in the note.
5. Ask the agent to edit the file, then click Refresh in the visual editor. Confirm the new text appears. Download the document, then ask the agent to close it. The downloaded text should match the saved file, and the closed view should stop working.

## Negative cases

1. Ask the agent to open an absolute path outside the allowed root. Caldera should reject it with `OUTSIDE_ROOT` and leave the file untouched.
2. Inspect a document, make a successful edit, then deliberately submit another edit with the old revision. Caldera should return `STALE_REVISION` and preserve the first edit. Inspect again before continuing.
3. Ask the agent to replace a valid diagram with invalid Mermaid through `caldera_edit`. It should receive an error and the original file should remain intact. Incomplete text entered directly in the visual editor's document source is a separate draft workflow.

## Data handling and limits

The MCP server and visual editor work locally. They do not send tool traffic to Caldera's hosted service. Tool results are available to the user's AI client and provider. The optional snapshot workflow loads the Caldera website and places diagram source in a URL fragment that anyone holding the link can read.

Live links expire when the document closes, the MCP connection ends or eight hours pass. Agent edits require Refresh in an already open editor. A crash can leave a lock requiring manual recovery. The plugin does not provide a hosted MCP endpoint or attach to existing Caldera accounts.
