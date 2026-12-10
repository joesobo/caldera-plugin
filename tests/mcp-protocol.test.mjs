import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import * as fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
test("SDK client initializes stdio and sees app-only commit metadata", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "caldera-protocol-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [cli, "mcp", "--root", root],
    stderr: "pipe",
  });
  const client = new Client({ name: "caldera-test", version: "1" });
  t.after(() => client.close());
  await client.connect(transport);
  const { tools } = await client.listTools();
  assert.equal(tools.length, 7);
  assert.deepEqual(
    tools.find((tool) => tool.name === "caldera_commit")._meta.ui.visibility,
    ["app"],
  );
  const error = await client.callTool({
    name: "caldera_open",
    arguments: { path: path.join(os.tmpdir(), "outside.mmd") },
  });
  assert.equal(error.isError, true);
  assert.equal(error.structuredContent.code, "OUTSIDE_ROOT");
});
test("app-only commit check reads the document without changing its revision or file", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "caldera-probe-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [cli, "mcp", "--root", root],
    stderr: "pipe",
  });
  const client = new Client({ name: "caldera-probe-test", version: "1" });
  t.after(() => client.close());
  await client.connect(transport);
  const file = path.join(root, "diagram.mmd");
  const opened = await client.callTool({
    name: "caldera_open",
    arguments: { path: file, createSource: "flowchart LR\nA --> B\n" },
  });
  const before = opened.structuredContent;
  const stat = await fs.stat(file);

  const checked = await client.callTool({
    name: "caldera_commit",
    arguments: { documentId: before.documentId, checkOnly: true },
  });

  assert.equal(checked.isError, undefined);
  assert.deepEqual(checked.structuredContent, before);
  assert.equal(checked.structuredContent.receiptId, undefined);
  assert.equal(await fs.readFile(file, "utf8"), before.text);
  assert.equal((await fs.stat(file)).mtimeMs, stat.mtimeMs);
  const inspected = await client.callTool({
    name: "caldera_inspect",
    arguments: { documentId: before.documentId },
  });
  assert.equal(inspected.structuredContent.revision, before.revision);

  const saved = await client.callTool({
    name: "caldera_commit",
    arguments: {
      documentId: before.documentId,
      expectedRevision: before.revision,
      operationId: "edit-after-check",
      text: "flowchart LR\nA --> Edited\n",
    },
  });
  assert.equal(saved.isError, undefined);
  assert.ok(saved.structuredContent.receiptId);
  assert.equal(await fs.readFile(file, "utf8"), saved.structuredContent.text);

  const rejected = await client.callTool({
    name: "caldera_commit",
    arguments: {
      documentId: before.documentId,
      checkOnly: true,
      text: "ignored",
    },
  });
  assert.equal(rejected.isError, true);
  const unknown = await client.callTool({
    name: "caldera_commit",
    arguments: { documentId: "missing-document", checkOnly: true },
  });
  assert.equal(unknown.isError, true);
  assert.equal(unknown.structuredContent.code, "UNKNOWN_DOCUMENT");
});
test("stdio exits on EOF without a daemon", { timeout: 5000 }, async () => {
  const child = spawn(process.execPath, [cli, "mcp", "--root", os.tmpdir()], {
    stdio: ["pipe", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => {
    stdout += chunk;
  });
  child.stderr.on("data", (chunk) => {
    stderr += chunk;
  });
  const exit = once(child, "exit");
  child.stdin.end();
  assert.deepEqual(await exit, [0, null]);
  assert.equal(stdout, "");
  assert.equal(stderr, "");
});
test("CLI refuses missing roots and resolves version outside package cwd", {
  timeout: 5000,
}, async () => {
  const child = spawn(process.execPath, [cli, "mcp"], {
    cwd: os.tmpdir(),
    stdio: ["ignore", "pipe", "pipe"],
  });
  let errors = "";
  child.stderr.on("data", (chunk) => {
    errors += chunk;
  });
  const [status] = await once(child, "exit");
  assert.equal(status, 1);
  assert.match(errors, /--root/);
});
test("accepts older initialize handshake without custom compatibility options", {
  timeout: 5000,
}, async (t) => {
  const { createInterface } = await import("node:readline");
  const child = spawn(process.execPath, [cli, "mcp", "--root", os.tmpdir()], {
    stdio: ["pipe", "pipe", "pipe"],
  });
  t.after(() => {
    child.stdin.end();
  });
  const lines = createInterface({ input: child.stdout });
  const answer = once(lines, "line");
  child.stdin.write(
    `${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "legacy-test", version: "1" } } })}\n`,
  );
  const [line] = await answer;
  const response = JSON.parse(line);
  assert.equal(response.id, 1);
  assert.equal(response.result.protocolVersion, "2025-03-26");
  assert.equal(response.result.serverInfo.name, "caldera");
  const exit = once(child, "exit");
  child.stdin.end();
  assert.deepEqual(await exit, [0, null]);
});
