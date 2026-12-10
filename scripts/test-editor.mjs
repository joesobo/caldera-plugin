import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { chromium } from "@playwright/test";
import { build } from "esbuild";

const packageRoot = fileURLToPath(new URL("../", import.meta.url));
const root = await mkdtemp(path.join(os.tmpdir(), "caldera-editor-"));
const file = path.join(root, "architecture.md");
const prefix =
  "# Architecture\r\nKeep this introduction.\r\n\r\n```mermaid\r\n";
const suffix = "```\r\n\r\nKeep this conclusion.\r\n";
const original = `${prefix}flowchart LR\r\n A[Client] --> B[Draft]\r\n${suffix}`;
const client = new Client({ name: "Caldera integration host", version: "1" });
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [path.join(packageRoot, "dist/cli.js"), "mcp", "--root", root],
  stderr: "pipe",
});
let browser;
try {
  await client.connect(transport);
  const opened = await client.callTool({
    name: "caldera_open",
    arguments: { path: file, createSource: original },
  });
  assert.notEqual(opened.isError, true);
  const resource = await client.readResource({
    uri: "ui://caldera/editor.html",
  });
  const html = resource.contents[0].text;
  const host = await build({
    stdin: {
      contents: `
import {AppBridge,PostMessageTransport} from '@modelcontextprotocol/ext-apps/app-bridge';
const frame=document.querySelector('iframe');
const bridge=new AppBridge(null,{name:'Caldera integration host',version:'1'},{serverTools:{}});
bridge.oncalltool=params=>window.callCaldera(params);
bridge.oninitialized=async()=>{await bridge.sendToolInput({arguments:{path:${JSON.stringify(file)}}});await bridge.sendToolResult(${JSON.stringify(opened)});};
window.sendCalderaResult=result=>bridge.sendToolResult(result);
await bridge.connect(new PostMessageTransport(frame.contentWindow,frame.contentWindow));
frame.srcdoc=${JSON.stringify(html)};
`,
      resolveDir: packageRoot,
      sourcefile: "integration-host.mjs",
    },
    bundle: true,
    write: false,
    format: "esm",
    platform: "browser",
  });
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 950 },
  });
  const errors = [],
    requests = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => requests.push(request.url()));
  let commits = 0;
  await page.exposeFunction("callCaldera", async (params) => {
    if (params.name === "caldera_commit" && !params.arguments.checkOnly)
      commits++;
    return client.callTool(params);
  });
  await page.setContent(
    '<iframe title="Caldera editor" sandbox="allow-scripts" style="border:0;width:100%;height:920px"></iframe>',
  );
  await page.addScriptTag({
    content: host.outputFiles[0].text,
    type: "module",
  });
  const app = page.frameLocator("iframe");
  await app.locator(".diagram-canvas").waitFor();
  const saved = app.getByRole("status").filter({ hasText: /^Saved$/ });
  await saved.waitFor();
  // Edit the real canvas label through its normal WYSIWYG gesture.
  const draft = app
    .locator(".diagram-canvas")
    .getByText("Draft", { exact: true });
  await draft.dblclick();
  // Inline labels use a textarea; find the focused editable control after the gesture.
  const active = app.locator(":focus");
  await active.fill("Reviewed visually");
  await active.press("Enter");
  await saved.waitFor();
  await assertEventually(async () =>
    assert.match(await readFile(file, "utf8"), /Reviewed visually/),
  );
  assert.ok(commits > 0);
  await app.getByRole("button", { name: "Undo", exact: true }).first().click();
  await assertEventually(async () =>
    assert.equal(await readFile(file, "utf8"), original),
  );
  await app.getByRole("button", { name: "Redo", exact: true }).first().click();
  await assertEventually(async () =>
    assert.match(await readFile(file, "utf8"), /Reviewed visually/),
  );
  // Exercise a real model-side replacement, then the editor's explicit Refresh path.
  const current = await client.callTool({
    name: "caldera_inspect",
    arguments: { documentId: opened.structuredContent.documentId },
  });
  const changed = await client.callTool({
    name: "caldera_edit",
    arguments: {
      documentId: opened.structuredContent.documentId,
      expectedRevision: current.structuredContent.revision,
      operationId: randomUUID(),
      source: "flowchart LR\n A[Client] --> B[Agent update]\n",
    },
  });
  assert.notEqual(changed.isError, true, JSON.stringify(changed));
  await app.getByRole("button", { name: "Refresh", exact: true }).click();
  await app
    .locator(".diagram-canvas")
    .getByText("Agent update", { exact: true })
    .waitFor();
  const disk = await readFile(file, "utf8");
  assert.ok(disk.startsWith(prefix));
  assert.ok(disk.endsWith(suffix));
  assert.deepEqual(errors, []);
  assert.deepEqual(requests, []);
  const output = process.env.CALDERA_PROOF_DIR;
  if (output) {
    await mkdir(output, { recursive: true });
    await page.screenshot({ path: path.join(output, "local-editor.png") });
  }
  console.log(
    JSON.stringify({
      result: "passed",
      canvasEdit: true,
      undo: true,
      redo: true,
      agentRefresh: true,
      preservedMarkdown: true,
      commits,
      networkRequests: requests.length,
      editorBytes: Buffer.byteLength(html),
    }),
  );
} finally {
  await browser?.close();
  await client.close();
  await rm(root, { recursive: true, force: true });
}
async function assertEventually(check) {
  const deadline = Date.now() + 5000;
  for (;;) {
    try {
      return await check();
    } catch (error) {
      if (Date.now() > deadline) throw error;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
}
