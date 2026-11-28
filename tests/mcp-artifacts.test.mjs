import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const vendor = new URL("../vendor/", import.meta.url);
test("bundled editor and core match a clean source manifest", async () => {
  const metadata = JSON.parse(
    await readFile(new URL("metadata.json", vendor), "utf8"),
  );
  assert.equal(metadata.sourceDirty, false);
  assert.match(metadata.sourceCommit, /^[a-f0-9]{40}$/);
  for (const file of metadata.artifacts) {
    const bytes = await readFile(new URL(file.name, vendor));
    assert.equal(bytes.length, file.bytes);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), file.sha256);
  }
});
test("real packaged core edits Markdown through stdio and rejects stale writes", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "caldera-real-"));
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [
      fileURLToPath(new URL("../dist/cli.js", import.meta.url)),
      "mcp",
      "--root",
      root,
    ],
    stderr: "pipe",
  });
  const client = new Client({ name: "artifact-test", version: "1" });
  t.after(async () => {
    await client.close();
    await rm(root, { recursive: true, force: true });
  });
  await client.connect(transport);
  const file = path.join(root, "note.md");
  const prefix =
    "\uFEFF# Architecture\r\nKeep this prose.\r\n\r\n```mermaid\r\n";
  const suffix = "```\r\n\r\nKeep the tail.\r\n";
  const original = `${prefix}flowchart LR\r\n A[Start] --> B[End]\r\n${suffix}`;
  const opened = await client.callTool({
    name: "caldera_open",
    arguments: { path: file, createSource: original },
  });
  assert.notEqual(opened.isError, true);
  assert.equal(opened.structuredContent.inspection.kind, "flowchart");
  const args = {
    documentId: opened.structuredContent.documentId,
    expectedRevision: opened.structuredContent.revision,
    operationId: randomUUID(),
    source: "flowchart LR\n A[Start] --> B[Reviewed]\n",
  };
  const edited = await client.callTool({
    name: "caldera_edit",
    arguments: args,
  });
  assert.notEqual(edited.isError, true, JSON.stringify(edited));
  const saved = await readFile(file, "utf8");
  assert.ok(saved.startsWith(prefix));
  assert.ok(saved.endsWith(suffix));
  assert.match(saved, /Reviewed/);
  const verified = await client.callTool({
    name: "caldera_verify",
    arguments: {
      documentId: args.documentId,
      receiptId: edited.structuredContent.receiptId,
    },
  });
  assert.equal(verified.structuredContent.text, saved);
  const stale = await client.callTool({
    name: "caldera_edit",
    arguments: {
      ...args,
      operationId: randomUUID(),
      source: "flowchart LR\n X-->Y",
    },
  });
  assert.equal(stale.structuredContent.code, "STALE_REVISION");
  assert.equal(await readFile(file, "utf8"), saved);
  const resource = await client.readResource({
    uri: "ui://caldera/editor.html",
  });
  assert.equal(resource.contents[0].mimeType, "text/html;profile=mcp-app");
  assert.ok(resource.contents[0].text.length > 1_000_000);
  assert.deepEqual(resource.contents[0]._meta.ui.csp.connectDomains, []);
});
