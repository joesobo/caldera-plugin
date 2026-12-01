import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cp, mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const run = promisify(execFile);
for (const [clientName, rootVariable] of Object.entries({
  codex: "PLUGIN_ROOT",
  claude: "CLAUDE_PLUGIN_ROOT",
})) {
  const pluginRootPlaceholder = `\${${rootVariable}}`;
  test(`${clientName} plugin config launches a self-contained bundle with one discoverable bounded root`, {
    timeout: 30000,
  }, async (t) => {
    const temporary = await mkdtemp(path.join(os.tmpdir(), "caldera-bundle-"));
    t.after(() => rm(temporary, { recursive: true, force: true }));
    const plugin = path.join(temporary, "plugin with spaces");
    for (const directory of ["runtime", "vendor"]) {
      await cp(
        new URL(`../${directory}`, import.meta.url),
        path.join(plugin, directory),
        { recursive: true },
      );
    }
    const manifest = JSON.parse(
      await readFile(
        new URL(`../.${clientName}-plugin/plugin.json`, import.meta.url),
        "utf8",
      ),
    );
    let server;
    if (clientName === "codex") {
      assert.equal(manifest.mcpServers, "./mcp.json");
      const config = JSON.parse(
        await readFile(new URL("../mcp.json", import.meta.url), "utf8"),
      );
      assert.equal(
        config.$schema,
        "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json",
      );
      server = config.mcpServers.caldera;
    } else {
      server = manifest.mcpServers.caldera;
    }
    assert.equal(server.type, "stdio");
    assert.equal(server.command, "node");
    assert.deepEqual(server.args, [
      `${pluginRootPlaceholder}/runtime/cli.mjs`,
      "plugin-mcp",
    ]);
    const args = server.args.map((value) =>
      value.replace(pluginRootPlaceholder, plugin),
    );
    const cli = args[0];
    const { stdout, stderr } = await run(
      process.execPath,
      [cli, "doctor", "--json"],
      { cwd: temporary },
    );
    assert.equal(stderr, "");
    assert.equal(JSON.parse(stdout).ok, true);
    assert.equal(JSON.parse(stdout).version, manifest.version);
    const transport = new StdioClientTransport({
      command: process.execPath,
      args,
      cwd: temporary,
      env: { ...process.env, HOME: temporary, USERPROFILE: temporary },
      stderr: "pipe",
    });
    const client = new Client({ name: "bundle-test", version: "1" });
    t.after(() => client.close());
    await client.connect(transport);
    const root = await realpath(path.join(temporary, "Documents", "Caldera"));
    assert.match(
      client.getInstructions(),
      new RegExp(root.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
    );
    const outside = await client.callTool({
      name: "caldera_open",
      arguments: {
        path: path.join(temporary, "outside.mmd"),
        createSource: "flowchart LR\nA --> B\n",
      },
    });
    assert.equal(outside.structuredContent.code, "OUTSIDE_ROOT");
    const file = path.join(root, "bundle.mmd");
    const opened = await client.callTool({
      name: "caldera_open",
      arguments: { path: file, createSource: "flowchart LR\nA --> B\n" },
    });
    assert.notEqual(opened.isError, true);
    const snapshot = opened.structuredContent;
    const edit = await client.callTool({
      name: "caldera_edit",
      arguments: {
        documentId: snapshot.documentId,
        expectedRevision: snapshot.revision,
        operationId: "bundled-edit",
        source: "flowchart LR\nA --> C\n",
      },
    });
    assert.notEqual(edit.isError, true);
    const inspected = await client.callTool({
      name: "caldera_inspect",
      arguments: { documentId: snapshot.documentId },
    });
    assert.match(inspected.structuredContent.inspection.source, /A --> C/);
    assert.match(await readFile(file, "utf8"), /A --> C/);
    const verified = await client.callTool({
      name: "caldera_verify",
      arguments: {
        documentId: snapshot.documentId,
        receiptId: edit.structuredContent.receiptId,
      },
    });
    assert.notEqual(verified.isError, true);
    assert.equal(
      verified.structuredContent.receiptId,
      edit.structuredContent.receiptId,
    );
    const resource = await client.readResource({
      uri: "ui://caldera/editor.html",
    });
    assert.ok(resource.contents[0].text.includes("<!doctype html>"));
    const view = await client.callTool({
      name: "caldera_view",
      arguments: { documentId: snapshot.documentId },
    });
    assert.notEqual(view.isError, true);
    const url = new URL(view.structuredContent.url);
    const base = new URL(url.pathname, url.origin);
    const login = await fetch(new URL("bootstrap", base), {
      method: "POST",
      headers: { Origin: url.origin, "Content-Type": "application/json" },
      body: JSON.stringify({ token: url.hash.slice(1) }),
    });
    assert.equal(login.status, 200);
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const script = await fetch(new URL("bridge.js", base), {
      headers: { Cookie: cookie },
    });
    assert.equal(script.status, 200);
    assert.match(await script.text(), /Caldera/);
    const app = await fetch(new URL("app", base), {
      headers: { Cookie: cookie },
    });
    assert.equal(app.status, 200);
  });
}
