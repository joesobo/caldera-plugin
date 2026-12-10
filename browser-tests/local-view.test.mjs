import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { chromium, expect } from "@playwright/test";

const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
test("live local browser renders, saves, exports, refreshes agent edits, and stops on MCP EOF", {
  timeout: 30000,
}, async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "caldera-view-browser-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const client = new Client({ name: "local-view-test", version: "1" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [cli, "mcp", "--root", root],
    stderr: "pipe",
  });
  t.after(() => client.close());
  await client.connect(transport);
  const call = async (name, args) => {
    const result = await client.callTool({ name, arguments: args });
    assert.notEqual(result.isError, true, JSON.stringify(result));
    if (name === "caldera_view")
      assert.match(
        result.content[0].text,
        /\[Open live Caldera editor\]\(http:\/\/127\.0\.0\.1:/,
      );
    return result.structuredContent;
  };
  const opened = await call("caldera_open", {
    path: path.join(root, "diagram.mmd"),
    createSource: "flowchart LR\nA[Client] --> B[Draft]\n",
  });
  const link = await call("caldera_view", { documentId: opened.documentId });
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(link.url);
  assert.equal(new URL(page.url()).hash, "");
  const app = page.frameLocator("iframe");
  const draft = app
    .locator(".diagram-canvas")
    .getByText("Draft", { exact: true });
  await draft.waitFor();
  await draft.dblclick();
  await app.locator(":focus").press("ControlOrMeta+A");
  await app.locator(":focus").pressSequentially("Browser saved", { delay: 30 });
  await app.locator(":focus").press("Enter");
  await app
    .getByRole("status")
    .filter({ hasText: /^Saved$/ })
    .waitFor();
  await expect
    .poll(() => readFile(opened.path, "utf8"))
    .toContain("Browser saved");
  await app.getByRole("button", { name: "Undo", exact: true }).first().click();
  await expect
    .poll(() => readFile(opened.path, "utf8"))
    .toBe("flowchart LR\nA[Client] --> B[Draft]\n");
  await app.getByRole("button", { name: "Redo", exact: true }).first().click();
  await expect
    .poll(() => readFile(opened.path, "utf8"))
    .toContain("Browser saved");
  const downloadEvent = page.waitForEvent("download");
  const exportTrigger = app.locator('summary[aria-label="Export"]');
  await app.getByRole("button", { name: "Edit Mermaid source" }).click();
  await app
    .getByRole("button", { name: "Download Mermaid source", exact: true })
    .click();
  const download = await downloadEvent;
  assert.equal(
    await readFile(await download.path(), "utf8"),
    await readFile(opened.path, "utf8"),
  );
  assert.equal(download.suggestedFilename(), "diagram.mmd");
  await app.getByRole("button", { name: "Close Mermaid source" }).click();
  const svgEvent = page.waitForEvent("download");
  await exportTrigger.click();
  await app.getByRole("button", { name: "Export SVG", exact: true }).click();
  const svg = await svgEvent;
  assert.equal(svg.suggestedFilename(), "diagram.svg");
  assert.match(await readFile(await svg.path(), "utf8"), /<svg\b/);
  const pngEvent = page.waitForEvent("download");
  await exportTrigger.click();
  await app.getByRole("button", { name: "Export PNG", exact: true }).click();
  const png = await pngEvent;
  assert.equal(png.suggestedFilename(), "diagram.png");
  assert.deepEqual(
    [...(await readFile(await png.path())).subarray(0, 8)],
    [137, 80, 78, 71, 13, 10, 26, 10],
  );
  const current = await call("caldera_inspect", {
    documentId: opened.documentId,
  });
  await call("caldera_edit", {
    documentId: opened.documentId,
    expectedRevision: current.revision,
    operationId: "agent-edit",
    source: "flowchart LR\nA[Client] --> B[Agent updated]\n",
  });
  await app.getByRole("button", { name: "Refresh", exact: true }).click();
  await app
    .locator(".diagram-canvas")
    .getByText("Agent updated", { exact: true })
    .waitFor();
  await page.goto(link.url);
  await app
    .locator(".diagram-canvas")
    .getByText("Agent updated", { exact: true })
    .waitFor();
  assert.deepEqual(errors, []);
  await call("caldera_close", { documentId: opened.documentId });
  assert.equal((await fetch(link.url)).status, 404);
  const active = await call("caldera_open", { path: opened.path });
  const activeLink = await call("caldera_view", {
    documentId: active.documentId,
  });
  await client.close();
  await assert.rejects(fetch(activeLink.url));
  await assert.rejects(readFile(`${opened.path}.caldera-lock`), {
    code: "ENOENT",
  });
});
