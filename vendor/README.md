# Local MCP Apps prototype artifacts

Run `npm run build:mcp` from the private Caldera checkout. Copy the entire `.caldera/mcp-app/` output folder into the public package's `vendor/`. No private checkout, browser process, Vite server or runtime npm dependency is required by these outputs. `metadata.json` records source commit, dirty state, byte counts and SHA-256 hashes. Rebuild from a clean committed tree before publishing.

## Node core

`core.mjs` is plain ESM. Node >=22 with Web Crypto is required.

```ts
type DocumentInput = {
  text: string;
  format: "mermaid" | "markdown";
  blockIndex?: number; // zero-based, default 0
};
async function inspectDocument(input: DocumentInput): Promise<{
  source: string;
  kind: string | null;
  blocks: Array<{ index: number; label: string }>;
  sourceHash: string;
  capabilities: unknown;
}>;
async function replaceDiagram(
  input: DocumentInput & { source: string },
): Promise<{ text: string }>;
```

Both functions reuse Caldera's production source inspector and Markdown boundaries. Invalid source throws an error, often with `code` and `diagnostics`. The server may still open raw documents when inspection fails. Replacements validate source and reject missing/unclosed blocks and fence injection. Prose, BOM and surrounding newline spelling remain intact. Functions never read or write files. The caller owns path authorization, size limits, expected full-document revisions and atomic persistence.

## App host contract

Serve `mcp-app.html` as `text/html;profile=mcp-app` with MCP Apps resource metadata. Advertise empty `connectDomains` and `resourceDomains` in the resource CSP. The HTML also denies all network requests, permits inline bundled scripts/styles and data/blob images, and includes no hosted application startup. Do not weaken this policy for remote images, links or fonts.

The UI uses official `@modelcontextprotocol/ext-apps` 2.0.4 and split client/core SDK 2.4.0. Register `ontoolresult` before connecting. Tool result `structuredContent` contains:

```ts
type Snapshot = {
  documentId: string;
  path: string;
  format: "mermaid" | "markdown";
  text: string;
  revision: string;
  blockIndex: number;
  saveState: "saved";
  inspection?: unknown;
  receiptId?: string;
};
```

`caldera_inspect({documentId})` refreshes. The editor opens read-only unless the host advertises `serverTools` and allows a check through the app-only `caldera_commit({documentId,checkOnly:true})` route. This check reads the current snapshot without changing the file. A normal `caldera_commit({documentId,expectedRevision,text,operationId})` saves full text and must return matching text and a nonempty receiptId. Error results use `isError: true` and structured `code`/`message`. The server must not require valid Mermaid for full-document commits. The UI retains invalid raw source, serializes saves, and preserves edits made during an in-flight save. A failed or stale write pauses editing and retains local text. The Caldera menu can download the draft, discard unsaved edits locally, or reload the file when the host connection works.

The header's **Export** control downloads the current diagram as PNG or SVG. The source pane downloads the full Mermaid or Markdown document. These downloads work in read-only mode. The widget requests downloads through hosts that advertise `downloadFile`. The local browser view downloads directly.

The editor requests 640 CSS pixels of height in inline mode, capped by the host's `maxHeight`. With a fixed host height or in fullscreen, the editor fills the space the host provides.

The real `SharedDiagramSurface` owns canvas and live-source operations. This embed host owns full-document Undo/Redo and persistence; ordinary application behavior is unchanged. Markdown source shows the full document. Use the diagram selector for other fences.

## Prototype limits

Use explicit Refresh after model tools modify the file. Host `ontoolresult` updates are accepted when clean; updates during local edits are refused visibly. There is no background polling, broker, collaborative merge or headless image export. The host must deliver an initial snapshot. An iframe client must support MCP Apps; actual desktop-client sandbox acceptance is a separate integration check. Pending edits can be lost if the client destroys the iframe without honoring beforeunload. Third-party runtime notices and licenses accompany the artifacts.
