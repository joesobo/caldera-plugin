import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { request, Server } from "node:http";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { loadCore } from "../dist/core.js";
import { Documents } from "../dist/documents.js";
import { LocalViews } from "../dist/localView.js";

async function setup(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), "caldera-view-"));
  const documents = await Documents.create([root], loadCore);
  const views = new LocalViews(documents);
  t.after(async () => {
    await views.close();
    await documents.close();
    await rm(root, { recursive: true, force: true });
  });
  const snapshot = await documents.open({
    path: path.join(root, "diagram.mmd"),
    createSource: "flowchart LR\nA --> B\n",
  });
  const link = await views.open(snapshot.documentId);
  const url = new URL(link.url);
  const base = new URL(url.pathname, url.origin);
  const post = (route, value, headers = {}) =>
    fetch(new URL(route, base), {
      method: "POST",
      headers: {
        Origin: url.origin,
        "Content-Type": "application/json",
        ...headers,
      },
      body: JSON.stringify(value),
    });
  const login = await post("bootstrap", { token: url.hash.slice(1) });
  assert.equal(login.status, 200);
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const tool = (value, headers) =>
    post("tool", value, { Cookie: cookie, ...headers });
  return {
    root,
    documents,
    views,
    snapshot,
    link,
    base,
    url,
    cookie,
    post,
    tool,
  };
}
test("local view authenticates once, scopes documents, validates calls and saves with real vendor core", async (t) => {
  const { root, documents, views, snapshot, base, url, cookie, post, tool } =
    await setup(t);
  assert.match(url.hostname, /^127\.0\.0\.1$/);
  assert.equal(
    (await post("bootstrap", { token: url.hash.slice(1) })).status,
    403,
  );
  assert.equal((await fetch(new URL("app", base))).status, 403);
  assert.equal((await post("bootstrap", { token: "wrong" })).status, 403);
  assert.equal(
    (
      await tool(
        {
          name: "caldera_inspect",
          arguments: { documentId: snapshot.documentId },
        },
        { Origin: "https://evil.example" },
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await tool(
        {
          name: "caldera_inspect",
          arguments: { documentId: snapshot.documentId },
        },
        { "Sec-Fetch-Site": "cross-site" },
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await tool({
        name: "caldera_open",
        arguments: { path: "/tmp/private.mmd" },
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await tool({
        name: "caldera_commit",
        arguments: { documentId: snapshot.documentId },
      })
    ).status,
    400,
  );
  const other = await documents.open({
    path: path.join(root, "other.mmd"),
    createSource: "flowchart LR\nC --> D\n",
  });
  assert.equal(
    (
      await tool({
        name: "caldera_inspect",
        arguments: { documentId: other.documentId },
      })
    ).status,
    403,
  );
  const inspection = await (
    await tool({
      name: "caldera_inspect",
      arguments: { documentId: snapshot.documentId },
    })
  ).json();
  assert.deepEqual(
    inspection.structuredContent,
    JSON.parse(JSON.stringify(await documents.inspect(snapshot.documentId))),
  );
  assert.deepEqual(
    JSON.parse(inspection.content[0].text),
    inspection.structuredContent,
  );
  const saved = await (
    await tool({
      name: "caldera_commit",
      arguments: {
        documentId: snapshot.documentId,
        expectedRevision: snapshot.revision,
        operationId: randomUUID(),
        text: "flowchart LR\nA --> Updated\n",
      },
    })
  ).json();
  assert.equal(saved.isError, undefined);
  assert.equal(
    await readFile(snapshot.path, "utf8"),
    saved.structuredContent.text,
  );
  const app = await fetch(new URL("app", base), {
    headers: { Cookie: cookie },
  });
  assert.match((await app.json()).html, /connect-src 'none'/);
  const reopened = await views.open(snapshot.documentId);
  assert.equal(new URL(reopened.url).pathname, url.pathname);
  await documents.release(snapshot.documentId);
  const closed = await (
    await tool({
      name: "caldera_inspect",
      arguments: { documentId: snapshot.documentId },
    })
  ).json();
  assert.equal(closed.structuredContent.code, "UNKNOWN_DOCUMENT");
  views.invalidate(snapshot.documentId);
  assert.equal((await fetch(base)).status, 404);
});
test("local view commit check preserves the file and requires its authenticated document", async (t) => {
  const { documents, snapshot, post, tool, root } = await setup(t);

  const checkedResponse = await tool({
    name: "caldera_commit",
    arguments: { documentId: snapshot.documentId, checkOnly: true },
  });
  const checked = await checkedResponse.json();

  assert.equal(checkedResponse.status, 200);
  assert.equal(checked.isError, undefined);
  assert.equal(checked.structuredContent.revision, snapshot.revision);
  assert.equal(checked.structuredContent.text, snapshot.text);
  assert.equal(checked.structuredContent.receiptId, undefined);
  assert.equal(await readFile(snapshot.path, "utf8"), snapshot.text);
  assert.equal(
    (await documents.inspect(snapshot.documentId)).revision,
    snapshot.revision,
  );
  assert.equal(
    (
      await post("tool", {
        name: "caldera_commit",
        arguments: { documentId: snapshot.documentId, checkOnly: true },
      })
    ).status,
    403,
  );
  const other = await documents.open({
    path: path.join(root, "other.mmd"),
    createSource: "flowchart LR\nC --> D\n",
  });
  assert.equal(
    (
      await tool({
        name: "caldera_commit",
        arguments: { documentId: other.documentId, checkOnly: true },
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await tool({
        name: "caldera_commit",
        arguments: {
          documentId: snapshot.documentId,
          checkOnly: true,
          text: "ignored",
        },
      })
    ).status,
    400,
  );
});
test("wrong Host, absent Origin, oversized payload and arbitrary routes fail before document dispatch", async (t) => {
  const { base, cookie, tool, snapshot } = await setup(t);
  const status = await new Promise((resolve, reject) => {
    const req = request(base, { headers: { Host: "evil.example" } }, (res) => {
      res.resume();
      resolve(res.statusCode);
    });
    req.on("error", reject);
    req.end();
  });
  assert.equal(status, 403);
  assert.equal(
    (
      await fetch(new URL("tool", base), {
        method: "POST",
        headers: { Cookie: cookie, "Content-Type": "application/json" },
        body: "{}",
      })
    ).status,
    403,
  );
  assert.equal((await tool({ padding: "x".repeat(6_004_097) })).status, 400);
  assert.equal((await fetch(new URL("../../etc/passwd", base))).status, 404);
  assert.equal(
    (
      await tool({
        name: "caldera_inspect",
        arguments: { documentId: snapshot.documentId, path: "unexpected" },
      })
    ).status,
    400,
  );
});
test("expired views and closed listener cannot dispatch", async (t) => {
  const { views, base, tool, snapshot } = await setup(t);
  // Expiry is deterministic without waiting eight hours or adding a runtime polling timer.
  const now = Date.now;
  try {
    Date.now = () => now() + 9 * 60 * 60 * 1000;
    assert.equal(
      (
        await tool({
          name: "caldera_inspect",
          arguments: { documentId: snapshot.documentId },
        })
      ).status,
      404,
    );
  } finally {
    Date.now = now;
  }
  await views.close();
  await assert.rejects(fetch(base));
});

test("closing during inspection prevents listener startup", async () => {
  const inspected = Promise.withResolvers();
  const views = new LocalViews({ inspect: () => inspected.promise });
  const opening = views.open("document");
  await views.close();
  inspected.resolve();
  await assert.rejects(opening, { code: "CLOSED" });
  await assert.rejects(views.open("document"), { code: "CLOSED" });
});

test("closing during startup rejects pending opens and shares shutdown", async (t) => {
  const views = new LocalViews({ inspect: async () => {} });
  t.after(() => views.close());
  const originalListen = Server.prototype.listen;
  let start;
  t.mock.method(Server.prototype, "listen", function (...args) {
    start = () => Reflect.apply(originalListen, this, args);
    return this;
  });
  const opening = views.open("document");
  await Promise.resolve();
  assert.equal(typeof start, "function");
  const closed = views.close();
  assert.equal(views.close(), closed);
  const rejected = assert.rejects(opening, { code: "CLOSED" });
  start();
  await Promise.all([closed, rejected]);
  await assert.rejects(views.open("document"), { code: "CLOSED" });
});

test("listener errors allow retry and concurrent opens share one startup", async (t) => {
  const views = new LocalViews({ inspect: async () => {} });
  t.after(() => views.close());
  const originalListen = Server.prototype.listen;
  let attempts = 0;
  let failedServer;
  let failedCallback;
  t.mock.method(Server.prototype, "listen", function (...args) {
    attempts += 1;
    if (attempts === 1) {
      failedServer = this;
      failedCallback = args[2];
      this.once("listening", args[2]);
      queueMicrotask(() => this.emit("error", new Error("Listener failed")));
      return this;
    }
    return Reflect.apply(originalListen, this, args);
  });
  await assert.rejects(views.open("document"), /Listener failed/);
  assert.equal(
    failedServer.listeners("listening").includes(failedCallback),
    false,
  );
  assert.equal(failedServer.listenerCount("error"), 0);
  const links = await Promise.all([
    views.open("document"),
    views.open("other"),
  ]);
  assert.equal(attempts, 2);
  assert.equal(new URL(links[0].url).origin, new URL(links[1].url).origin);
  assert.notEqual(
    new URL(links[0].url).pathname,
    new URL(links[1].url).pathname,
  );
  assert.equal((await fetch(links[0].url)).status, 200);
  await views.close();
  await assert.rejects(fetch(links[0].url));
});

for (const route of ["bootstrap", "tool"]) {
  for (const revocation of ["expiry", "invalidation"]) {
    test(`${route} rejects ${revocation} while receiving its body`, {
      timeout: 10000,
    }, async (t) => {
      const { views, snapshot, base, url, cookie } = await setup(t);
      const link = await views.open(snapshot.documentId);
      const payload = JSON.stringify(
        route === "bootstrap"
          ? { token: new URL(link.url).hash.slice(1) }
          : {
              name: "caldera_commit",
              arguments: {
                documentId: snapshot.documentId,
                expectedRevision: snapshot.revision,
                operationId: randomUUID(),
                text: "flowchart LR\nA --> Late\n",
              },
            },
      );
      const entered = Promise.withResolvers();
      const originalBody = views.body.bind(views);
      t.mock.method(views, "body", (req) => {
        entered.resolve();
        return originalBody(req);
      });
      let req;
      const response = new Promise((resolve, reject) => {
        req = request(
          new URL(route, base),
          {
            method: "POST",
            headers: {
              Origin: url.origin,
              Cookie: cookie,
              "Content-Type": "application/json",
              "Content-Length": Buffer.byteLength(payload),
            },
          },
          (res) => {
            res.resume();
            res.on("end", () => resolve(res));
          },
        );
        req.on("error", reject);
        req.write(payload.slice(0, 20));
      });
      t.after(() => req.destroy());
      await entered.promise;
      if (revocation === "expiry") {
        t.mock.method(Date, "now", () => Date.parse(link.expiresAt) + 1);
      } else {
        views.invalidate(snapshot.documentId);
      }
      req.end(payload.slice(20));
      const res = await response;
      assert.equal(res.statusCode, 404);
      assert.equal(res.headers["set-cookie"], undefined);
      assert.equal(await readFile(snapshot.path, "utf8"), snapshot.text);
    });
  }
}
