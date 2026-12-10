import { z } from "zod";
import { DocumentError, MAX_BYTES } from "./documents.js";

export const documentIdSchema = z.string().min(1).max(256);
export const textSchema = z.string().max(MAX_BYTES);
export const revisionSchema = z.string().regex(/^[a-f0-9]{64}$/);
export const inspectSchema = z
  .object({ documentId: documentIdSchema })
  .strict();
export const commitSchema = z
  .object({
    documentId: documentIdSchema,
    expectedRevision: revisionSchema,
    text: textSchema,
    operationId: documentIdSchema,
  })
  .strict();
export const commitInputSchema = z.union([
  commitSchema,
  z
    .object({ documentId: documentIdSchema, checkOnly: z.literal(true) })
    .strict(),
]);
export async function toolResult<T extends Record<string, unknown>>(
  action: () => Promise<T>,
) {
  try {
    const value = await action();
    return {
      content: [{ type: "text" as const, text: JSON.stringify(value) }],
      structuredContent: value,
    };
  } catch (error) {
    const code = error instanceof DocumentError ? error.code : "DOCUMENT_ERROR";
    const message =
      error instanceof Error ? error.message : "Document operation failed";
    return {
      isError: true,
      content: [{ type: "text" as const, text: message }],
      structuredContent: { code, message },
    };
  }
}
