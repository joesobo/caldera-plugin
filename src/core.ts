import { z } from "zod";
export type Format = "mermaid" | "markdown";
export type DocumentInput = {
  text: string;
  format: Format;
  blockIndex: number;
};
export interface Core {
  inspectDocument(input: DocumentInput): Promise<unknown>;
  replaceDiagram(input: DocumentInput & { source: string }): Promise<unknown>;
}
export const inspectionSchema = z.object({
  source: z.string(),
  kind: z.string().nullable(),
  blocks: z.array(
    z.object({ index: z.number().int().nonnegative(), label: z.string() }),
  ),
  sourceHash: z.string(),
  capabilities: z.unknown(),
});
export const replacementSchema = z.object({ text: z.string() });
export const vendorUrl = (file: string) =>
  new URL(`../vendor/${file}`, import.meta.url);
export async function loadCore(): Promise<Core> {
  const module: unknown = await import(vendorUrl("core.mjs").href);
  if (
    typeof module !== "object" ||
    module === null ||
    !("inspectDocument" in module) ||
    typeof module.inspectDocument !== "function" ||
    !("replaceDiagram" in module) ||
    typeof module.replaceDiagram !== "function"
  )
    throw new Error("Bundled core has invalid exports");
  const { inspectDocument, replaceDiagram } = module;
  return {
    inspectDocument: async (input) => inspectDocument(input),
    replaceDiagram: async (input) => replaceDiagram(input),
  };
}
