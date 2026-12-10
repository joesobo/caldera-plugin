import { readFile } from "node:fs/promises";
import {
  RESOURCE_MIME_TYPE,
  registerAppResource,
  registerAppTool,
} from "@modelcontextprotocol/ext-apps/server";
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { vendorUrl } from "./core.js";
import type { Documents } from "./documents.js";
import { LocalViews } from "./localView.js";
import {
  commitInputSchema,
  documentIdSchema,
  inspectSchema,
  revisionSchema,
  textSchema,
  toolResult,
} from "./toolProtocol.js";
export const VERSION = "0.5.1";
export const RESOURCE_URI = "ui://caldera/editor.html";
export function createServer(documents: Documents) {
  const server = new McpServer(
    { name: "caldera", version: VERSION },
    {
      instructions: `Caldera can read and write diagram files only inside these authorized folders: ${JSON.stringify(documents.allowedRoots)}. Use absolute file paths inside these folders. For new diagrams, use caldera_open with createSource, inspect before editing, verify saves, and return caldera_view for a live local editor link. Access to other folders requires a separately configured mcp --root server.`,
    },
  );
  const views = new LocalViews(documents);
  const originalClose = server.close.bind(server);
  server.close = async () => {
    await views.close();
    await originalClose();
  };
  server.registerTool(
    "caldera_view",
    {
      description:
        "Get a live local browser link for an open document. Open it on the MCP machine; it lasts only while this connection remains open (up to eight hours).",
      inputSchema: inspectSchema,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args) => {
      const response = await toolResult(() => views.open(args.documentId));
      if ("url" in response.structuredContent) {
        const view = response.structuredContent;
        return {
          ...response,
          content: [
            {
              type: "text" as const,
              text: `[Open live Caldera editor](${view.url})\n\n${view.message} Expires at ${view.expiresAt}.`,
            },
          ],
        };
      }
      return response;
    },
  );
  server.registerTool(
    "caldera_close",
    {
      description:
        "Close an open document, release its file lock and invalidate its local browser views.",
      inputSchema: inspectSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        openWorldHint: false,
      },
    },
    (args) =>
      toolResult(async () => {
        const closed = await documents.release(args.documentId);
        views.invalidate(args.documentId);
        return closed;
      }),
  );
  const meta = { ui: { resourceUri: RESOURCE_URI } };
  registerAppTool(
    server,
    "caldera_open",
    {
      description:
        "Open or exclusively create a local Mermaid file or Markdown note within an allowed root.",
      inputSchema: z.object({
        path: z.string().min(1).max(4096),
        createSource: textSchema.optional(),
        blockIndex: z.number().int().nonnegative().max(10000).optional(),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        openWorldHint: false,
      },
      _meta: meta,
    },
    (args) => toolResult(() => documents.open(args)),
  );
  registerAppTool(
    server,
    "caldera_inspect",
    {
      description:
        "Read the current full file revision and selected diagram inspection.",
      inputSchema: inspectSchema,
      annotations: { readOnlyHint: true, openWorldHint: false },
      _meta: meta,
    },
    (args) => toolResult(() => documents.inspect(args.documentId)),
  );
  registerAppTool(
    server,
    "caldera_edit",
    {
      description:
        "Replace the selected diagram source with a full-file revision precondition. Retry with the same operationId and payload.",
      inputSchema: z.object({
        documentId: documentIdSchema,
        expectedRevision: revisionSchema,
        source: textSchema,
        operationId: documentIdSchema,
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
      _meta: meta,
    },
    (args) => toolResult(() => documents.write(args)),
  );
  registerAppTool(
    server,
    "caldera_verify",
    {
      description:
        "Reread persisted content and optionally verify a save receipt.",
      inputSchema: z.object({
        documentId: documentIdSchema,
        receiptId: documentIdSchema.optional(),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
      _meta: meta,
    },
    (args) =>
      toolResult(() => documents.verify(args.documentId, args.receiptId)),
  );
  registerAppTool(
    server,
    "caldera_commit",
    {
      description:
        "Save complete file text from the editor, including invalid drafts, with a revision precondition. Set checkOnly to true to check editor access without writing.",
      inputSchema: commitInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
      _meta: { ui: { resourceUri: RESOURCE_URI, visibility: ["app"] } },
    },
    (args) =>
      toolResult(() =>
        "checkOnly" in args
          ? documents.inspect(args.documentId)
          : documents.write(args),
      ),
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
