import { readFile } from "node:fs/promises";
import {
  RESOURCE_MIME_TYPE,
  registerAppResource,
  registerAppTool,
} from "@modelcontextprotocol/ext-apps/server";
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { vendorUrl } from "./core.js";
import {
  DocumentError,
  type Documents,
  MAX_BYTES,
  type Snapshot,
} from "./documents.js";
export const VERSION = "0.2.0";
export const RESOURCE_URI = "ui://caldera/editor.html";
export function createServer(documents: Documents) {
  const server = new McpServer({ name: "caldera", version: VERSION });
  const id = z.string().min(1).max(256);
  const text = z.string().max(MAX_BYTES);
  const expectedRevision = z.string().regex(/^[a-f0-9]{64}$/);
  const result = async (action: () => Promise<Snapshot>) => {
    try {
      const snapshot = await action();
      return {
        content: [{ type: "text" as const, text: JSON.stringify(snapshot) }],
        structuredContent: snapshot,
      };
    } catch (error) {
      const code =
        error instanceof DocumentError ? error.code : "DOCUMENT_ERROR";
      const message =
        error instanceof Error ? error.message : "Document operation failed";
      return {
        isError: true,
        content: [{ type: "text" as const, text: message }],
        structuredContent: { code, message },
      };
    }
  };
  const meta = { ui: { resourceUri: RESOURCE_URI } };
  registerAppTool(
    server,
    "caldera_open",
    {
      description:
        "Open or exclusively create a local Mermaid file or Markdown note within an allowed root.",
      inputSchema: z.object({
        path: z.string().min(1).max(4096),
        createSource: text.optional(),
        blockIndex: z.number().int().nonnegative().max(10000).optional(),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        openWorldHint: false,
      },
      _meta: meta,
    },
    (args) => result(() => documents.open(args)),
  );
  registerAppTool(
    server,
    "caldera_inspect",
    {
      description:
        "Read the current full file revision and selected diagram inspection.",
      inputSchema: z.object({ documentId: id }),
      annotations: { readOnlyHint: true, openWorldHint: false },
      _meta: meta,
    },
    (args) => result(() => documents.inspect(args.documentId)),
  );
  registerAppTool(
    server,
    "caldera_edit",
    {
      description:
        "Replace the selected diagram source with a full-file revision precondition. Retry with the same operationId and payload.",
      inputSchema: z.object({
        documentId: id,
        expectedRevision,
        source: text,
        operationId: id,
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
      _meta: meta,
    },
    (args) => result(() => documents.write(args)),
  );
  registerAppTool(
    server,
    "caldera_verify",
    {
      description:
        "Reread persisted content and optionally verify a save receipt.",
      inputSchema: z.object({ documentId: id, receiptId: id.optional() }),
      annotations: { readOnlyHint: true, openWorldHint: false },
      _meta: meta,
    },
    (args) => result(() => documents.verify(args.documentId, args.receiptId)),
  );
  registerAppTool(
    server,
    "caldera_commit",
    {
      description:
        "Save complete file text from the editor, including invalid drafts, with a revision precondition.",
      inputSchema: z.object({
        documentId: id,
        expectedRevision,
        text,
        operationId: id,
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
      _meta: { ui: { resourceUri: RESOURCE_URI, visibility: ["app"] } },
    },
    (args) => result(() => documents.write(args)),
  );
  registerAppResource(
    server,
    "Caldera editor",
    RESOURCE_URI,
    { mimeType: RESOURCE_MIME_TYPE },
    async () => ({
      contents: [
        {
          uri: RESOURCE_URI,
          mimeType: RESOURCE_MIME_TYPE,
          text: await readFile(vendorUrl("mcp-app.html"), "utf8"),
          _meta: {
            ui: {
              csp: {
                connectDomains: [],
                resourceDomains: [],
                frameDomains: [],
                baseUriDomains: [],
              },
            },
          },
        },
      ],
    }),
  );
  return server;
}
