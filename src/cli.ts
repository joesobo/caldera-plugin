#!/usr/bin/env node
import { createHash } from "node:crypto";
import { access, mkdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { z } from "zod";
import { loadCore, vendorUrl } from "./core.js";
import { Documents } from "./documents.js";
import { createServer, VERSION } from "./server.js";

async function main(args: string[]) {
  if (Number(process.versions.node.split(".")[0]) < 22)
    throw new Error("Caldera requires Node.js 22 or later");
  if (args.length === 1 && args[0] === "--version") {
    console.log(VERSION);
    return;
  }
  if (args[0] === "doctor" && args.length === 2 && args[1] === "--json") {
    const artifacts = await Promise.all(
      ["core.mjs", "mcp-app.html", "metadata.json"].map(async (name) => {
        try {
          await access(vendorUrl(name));
          return { name, available: true };
        } catch {
          return { name, available: false };
        }
      }),
    );
    let coreError: string | undefined;
    try {
      const manifest = z
        .object({
          sourceCommit: z.string().regex(/^[a-f0-9]{40}$/),
          sourceDirty: z.literal(false),
          artifacts: z
            .array(
              z.object({
                name: z.enum(["core.mjs", "mcp-app.html"]),
                bytes: z.number().int().positive(),
                sha256: z.string().regex(/^[a-f0-9]{64}$/),
              }),
            )
            .length(2),
        })
        .parse(JSON.parse(await readFile(vendorUrl("metadata.json"), "utf8")));
      if (new Set(manifest.artifacts.map((item) => item.name)).size !== 2)
        throw new Error("Duplicate artifact in manifest");
      for (const artifact of manifest.artifacts) {
        const bytes = await readFile(vendorUrl(artifact.name));
        if (
          bytes.length !== artifact.bytes ||
          createHash("sha256").update(bytes).digest("hex") !== artifact.sha256
        )
          throw new Error(`Artifact integrity mismatch: ${artifact.name}`);
      }
      await loadCore();
    } catch (error) {
      coreError =
        error instanceof Error ? error.message : "Invalid vendor bundle";
    }
    const ok = artifacts.every((item) => item.available) && !coreError;
    console.log(
      JSON.stringify({
        ok,
        version: VERSION,
        node: process.versions.node,
        transport: "stdio",
        artifacts,
        ...(coreError ? { coreError } : {}),
      }),
    );
    if (!ok) process.exitCode = 1;
    return;
  }
  if (args[0] !== "mcp" && args[0] !== "plugin-mcp")
    throw new Error(
      "Usage: caldera plugin-mcp | mcp --root <absolute directory> [--root <directory>] | doctor --json | --version",
    );
  const roots: string[] = [];
  if (args[0] === "plugin-mcp") {
    if (args.length !== 1)
      throw new Error(
        "plugin-mcp accepts no arguments; use mcp --root for custom folders",
      );
    const root = path.join(homedir(), "Documents", "Caldera");
    await mkdir(root, { recursive: true });
    roots.push(root);
  }
  for (let index = 1; index < args.length; index += 2) {
    const root = args[index + 1];
    if (args[index] !== "--root" || !root)
      throw new Error(
        "mcp accepts repeatable --root <absolute directory> only",
      );
    roots.push(root);
  }
  const documents = await Documents.create(roots, loadCore);
  const server = createServer(documents);
  let finish: (() => void) | undefined;
  const finished = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const stop = () => {
    finish?.();
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  server.server.onclose = stop;
  try {
    await server.connect(new StdioServerTransport());
    await finished;
  } finally {
    process.removeListener("SIGINT", stop);
    process.removeListener("SIGTERM", stop);
    await server.close();
    await documents.close();
  }
}
main(process.argv.slice(2)).catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
