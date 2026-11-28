import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import * as fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { loadCore } from "../dist/core.js";
import { Documents, MAX_BYTES } from "../dist/documents.js";

// Explicit test adapter, not a production Mermaid parser.
const fixture = {
  async inspectDocument({ text, format, blockIndex }) {
    const source =
      format === "markdown"
        ? text.split("```mermaid\r\n")[blockIndex + 1]?.split("```")[0]
        : text;
    if (source === undefined) throw new Error("Missing block");
    return {
      source,
      kind: "fixture",
      blocks: [{ index: 0, label: "Fixture" }],
      sourceHash: "fixture",
      capabilities: {},
    };
  },
  async replaceDiagram({ text, format, source }) {
    return {
      text:
        format === "markdown"
          ? text.replace(/(```mermaid\r\n)[\s\S]*?(```)/, `$1${source}$2`)
          : source,
    };
  },
};
async function setup(t, core = fixture) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "caldera-"));
  const owner = await Documents.create([root], async () => core);
  t.after(async () => {
    await owner.close();
    await fs.rm(root, { recursive: true, force: true });
  });
  return { root, owner, file: path.join(root, "diagram.mmd") };
}
const code = (value) => (error) => error.code === value;
test("requires bounded absolute roots", async () => {
  await assert.rejects(
    Documents.create([], async () => fixture),
    code("ROOT_REQUIRED"),
  );
  await assert.rejects(
    Documents.create([path.parse(os.tmpdir()).root], async () => fixture),
    code("INVALID_ROOT"),
  );
  await assert.rejects(
    Documents.create(["relative"], async () => fixture),
    code("INVALID_ROOT"),
  );
});
test("preserves Markdown prose and CRLF, persists and verifies receipt", async (t) => {
  const { root, owner } = await setup(t);
  const file = path.join(root, "note.md");
  const original =
    "Title\r\n\r\n```mermaid\r\nflowchart LR\r\n A-->B\r\n```\r\nTail\r\n";
  await fs.writeFile(file, original);
  const open = await owner.open({ path: file });
  const args = {
    documentId: open.documentId,
    expectedRevision: open.revision,
    operationId: "edit-1",
    source: "flowchart LR\r\n B-->C\r\n",
  };
  const saved = await owner.write(args);
  assert.equal(
    await fs.readFile(file, "utf8"),
    original.replace(" A-->B", " B-->C"),
  );
  assert.equal(
    (await owner.verify(open.documentId, saved.receiptId)).revision,
    saved.revision,
  );
  assert.deepEqual(await owner.write(args), saved);
  await assert.rejects(
    owner.write({ ...args, source: "different" }),
    code("OPERATION_REUSED"),
  );
});
test("stale revisions preserve current bytes and receipts detect external edits", async (t) => {
  const { owner, file } = await setup(t);
  const open = await owner.open({ path: file, createSource: "A" });
  const saved = await owner.write({
    documentId: open.documentId,
    expectedRevision: open.revision,
    operationId: "one",
    text: "invalid draft",
  });
  await fs.writeFile(file, "external");
  await assert.rejects(
    owner.write({
      documentId: open.documentId,
      expectedRevision: saved.revision,
      operationId: "two",
      text: "replace",
    }),
    code("STALE_REVISION"),
  );
  await assert.rejects(
    owner.verify(open.documentId, saved.receiptId),
    code("STALE_RECEIPT"),
  );
  assert.equal(await fs.readFile(file, "utf8"), "external");
});
test("rejects outside paths, symlink escapes and invalid UTF-8", async (t) => {
  const { owner, file, root } = await setup(t);
  await assert.rejects(
    owner.open({ path: path.join(os.tmpdir(), "outside.mmd") }),
    code("OUTSIDE_ROOT"),
  );
  await fs.symlink(
    os.tmpdir(),
    path.join(root, "escape"),
    process.platform === "win32" ? "junction" : "dir",
  );
  await assert.rejects(
    owner.open({
      path: path.join(root, "escape", "outside.mmd"),
      createSource: "x",
    }),
    code("OUTSIDE_ROOT"),
  );
  await fs.writeFile(file, Buffer.from([255]));
  await assert.rejects(owner.open({ path: file }));
});
test("ownership lock prevents another process owner and releases on close", async (t) => {
  const { owner, file, root } = await setup(t);
  await owner.open({ path: file, createSource: "A" });
  const other = await Documents.create([root], async () => fixture);
  t.after(() => other.close());
  await assert.rejects(other.open({ path: file }), code("LOCKED"));
  await owner.close();
  assert.equal((await other.open({ path: file })).text, "A");
});
test("serializes competing writes with one winning revision", async (t) => {
  const { owner, file } = await setup(t);
  const open = await owner.open({ path: file, createSource: "A" });
  const results = await Promise.allSettled(
    ["B", "C"].map((text) =>
      owner.write({
        documentId: open.documentId,
        expectedRevision: open.revision,
        operationId: text,
        text,
      }),
    ),
  );
  assert.equal(
    results.filter((result) => result.status === "fulfilled").length,
    1,
  );
  assert.equal(await fs.readFile(file, "utf8"), "B");
});
test("create never overwrites, size limits leave bytes intact", async (t) => {
  const { owner, file } = await setup(t);
  await fs.writeFile(file, "keep");
  const open = await owner.open({ path: file, createSource: "overwrite" });
  assert.equal(open.text, "keep");
  await assert.rejects(
    owner.write({
      documentId: open.documentId,
      expectedRevision: open.revision,
      operationId: "large",
      text: "x".repeat(MAX_BYTES + 1),
    }),
    code("TOO_LARGE"),
  );
  assert.equal(await fs.readFile(file, "utf8"), "keep");
});
test("external mutation during core work rejects save and cleans temporary file", async (t) => {
  let file;
  const core = {
    ...fixture,
    async replaceDiagram() {
      await fs.writeFile(file, "external");
      return { text: "replacement" };
    },
  };
  const setupResult = await setup(t, core);
  file = setupResult.file;
  const { owner, root } = setupResult;
  const open = await owner.open({ path: file, createSource: "original" });
  await assert.rejects(
    owner.write({
      documentId: open.documentId,
      expectedRevision: open.revision,
      operationId: "race",
      source: "new",
    }),
    code("STALE_REVISION"),
  );
  assert.equal(await fs.readFile(file, "utf8"), "external");
  assert.equal(
    (await fs.readdir(root)).some((name) => name.endsWith(".tmp")),
    false,
  );
});
test("failed exclusive create leaves an existing file intact", async (t) => {
  const { owner, file } = await setup(t);
  await fs.mkdir(file);
  await assert.rejects(
    owner.open({ path: file, createSource: "new" }),
    code("INVALID_FILE"),
  );
  assert.equal((await fs.stat(file)).isDirectory(), true);
});
test("no-op commits advance the file-session revision and return a receipt", async (t) => {
  const { owner, file } = await setup(t);
  const opened = await owner.open({ path: file, createSource: "A" });
  const saved = await owner.write({
    documentId: opened.documentId,
    expectedRevision: opened.revision,
    operationId: "noop",
    text: "A",
  });
  assert.notEqual(saved.revision, opened.revision);
  assert.ok(saved.receiptId);
  await assert.rejects(
    owner.verify(opened.documentId, "unknown"),
    code("UNKNOWN_RECEIPT"),
  );
});
test("invalid core replacement cannot overwrite a file", async (t) => {
  const { owner, file } = await setup(t, {
    ...fixture,
    async replaceDiagram() {
      return { text: 42 };
    },
  });
  const opened = await owner.open({ path: file, createSource: "keep" });
  await assert.rejects(
    owner.write({
      documentId: opened.documentId,
      expectedRevision: opened.revision,
      operationId: "invalid",
      source: "new",
    }),
  );
  assert.equal(await fs.readFile(file, "utf8"), "keep");
});
test("permission failure preserves the original and leaves no temporary file", {
  skip: process.platform === "win32" || process.getuid?.() === 0,
}, async (t) => {
  const { owner, file, root } = await setup(t);
  const opened = await owner.open({ path: file, createSource: "keep" });
  await fs.chmod(root, 0o500);
  try {
    await assert.rejects(
      owner.write({
        documentId: opened.documentId,
        expectedRevision: opened.revision,
        operationId: "permission",
        text: "new",
      }),
    );
    assert.equal(await fs.readFile(file, "utf8"), "keep");
    assert.equal(
      (await fs.readdir(root)).some((name) => name.endsWith(".tmp")),
      false,
    );
  } finally {
    await fs.chmod(root, 0o700);
  }
});
test("simultaneous reuse across files rejects the second payload", async (t) => {
  const { owner, file, root } = await setup(t);
  const one = await owner.open({ path: file, createSource: "A" });
  const two = await owner.open({
    path: path.join(root, "second.mmd"),
    createSource: "B",
  });
  const results = await Promise.allSettled(
    [one, two].map((opened) =>
      owner.write({
        documentId: opened.documentId,
        expectedRevision: opened.revision,
        operationId: "shared-id",
        text: "updated",
      }),
    ),
  );
  assert.equal(results[0].status, "fulfilled");
  assert.equal(results[1].status, "rejected");
  assert.equal(results[1].reason.code, "OPERATION_REUSED");
  assert.equal(await fs.readFile(two.path, "utf8"), "B");
});
test("concurrent retries share a failed save and release its operation ID after settlement", async (t) => {
  let enter;
  let finish;
  const started = new Promise((resolve) => {
    enter = resolve;
  });
  const gate = new Promise((resolve) => {
    finish = resolve;
  });
  const failure = new Error("Replacement failed");
  let attempts = 0;
  let failing = true;
  const { owner, file } = await setup(t, {
    ...fixture,
    async replaceDiagram(input) {
      attempts++;
      if (failing) {
        enter();
        await gate;
        throw failure;
      }
      return fixture.replaceDiagram(input);
    },
  });
  const opened = await owner.open({ path: file, createSource: "A" });
  const input = {
    documentId: opened.documentId,
    expectedRevision: opened.revision,
    operationId: "retry-failure",
    source: "B",
  };
  const first = owner.write(input);
  await started;
  const retry = owner.write({ ...input });
  const outcomes = Promise.allSettled([first, retry]);
  await assert.rejects(
    owner.write({ ...input, source: "C" }),
    code("OPERATION_REUSED"),
  );
  finish();
  for (const outcome of await outcomes) {
    assert.equal(outcome.status, "rejected");
    assert.equal(outcome.reason, failure);
  }
  assert.equal(attempts, 1);
  assert.equal(await fs.readFile(file, "utf8"), "A");

  failing = false;
  const saved = await owner.write({ ...input, source: "C" });
  assert.equal(attempts, 2);
  assert.equal(saved.text, "C");
  assert.deepEqual(await owner.write({ ...input, source: "C" }), saved);
  assert.equal(attempts, 2);
});

test("rejects invalid Unicode before writing and preserves BOM bytes", async (t) => {
  const { owner, file } = await setup(t);
  const original = "\uFEFFflowchart LR\r\n A-->B\r\n";
  const opened = await owner.open({ path: file, createSource: original });
  assert.equal(opened.text, original);
  await assert.rejects(
    owner.write({
      documentId: opened.documentId,
      expectedRevision: opened.revision,
      operationId: "surrogate",
      text: "\uD800",
    }),
    code("INVALID_TEXT"),
  );
  assert.equal(await fs.readFile(file, "utf8"), original);
});
test("concurrent opens keep document handles and locks bounded", async (t) => {
  const { owner, root } = await setup(t);
  const results = await Promise.allSettled(
    Array.from({ length: 66 }, (_, index) =>
      owner.open({ path: path.join(root, `${index}.mmd`), createSource: "A" }),
    ),
  );
  assert.equal(
    results.filter((result) => result.status === "fulfilled").length,
    64,
  );
  assert.equal(
    results
      .filter((result) => result.status === "rejected")
      .every((result) => result.reason.code === "HANDLE_LIMIT"),
    true,
  );
  assert.equal(
    (await fs.readdir(root)).filter((name) => name.endsWith(".caldera-lock"))
      .length,
    64,
  );
});

test("reopen reuses canonical Unicode paths and only the last block release unlocks", async (t) => {
  const { owner, root } = await setup(t);
  const file = path.join(root, "diagram 🐕.md");
  const opened = await owner.open({
    path: file,
    createSource: "prose\r\n```mermaid\r\nA\r\n```\r\n",
  });
  const alias = path.join(root, "alias.md");
  await fs.symlink(file, alias);
  for (let i = 0; i < 80; i++) {
    assert.equal(
      (await owner.open({ path: i % 2 ? alias : file })).documentId,
      opened.documentId,
    );
  }
  const second = await owner.open({ path: alias, blockIndex: 1 });
  assert.notEqual(second.documentId, opened.documentId);
  assert.equal(second.revision, opened.revision);
  assert.deepEqual(await owner.release(opened.documentId), {
    documentId: opened.documentId,
    closed: true,
  });
  const other = await Documents.create([root], async () => fixture);
  t.after(() => other.close());
  await assert.rejects(other.open({ path: file }), code("LOCKED"));
  await owner.release(second.documentId);
  const reopened = await other.open({ path: file });
  assert.notEqual(reopened.revision, opened.revision);
  await assert.rejects(
    owner.inspect(second.documentId),
    code("UNKNOWN_DOCUMENT"),
  );
});

test("failed opens release locks and handle capacity immediately", async (t) => {
  const { owner, root } = await setup(t);
  for (let i = 0; i < 70; i++) {
    const file = path.join(root, `missing-${i}.mmd`);
    await assert.rejects(owner.open({ path: file }), code("ENOENT"));
    await assert.rejects(fs.stat(`${file}.caldera-lock`), code("ENOENT"));
  }
  const file = path.join(root, "invalid.mmd");
  await fs.writeFile(file, Buffer.from([255]));
  await assert.rejects(owner.open({ path: file }));
  await assert.rejects(fs.stat(`${file}.caldera-lock`), code("ENOENT"));
  await fs.writeFile(file, "fixed");
  assert.equal((await owner.open({ path: file })).text, "fixed");
});

test("320 no-op saves roll receipts without exhausting autosave or replaying an expired outcome", async (t) => {
  const { owner, file } = await setup(t);
  let snapshot = await owner.open({ path: file, createSource: "A" });
  const firstInput = {
    documentId: snapshot.documentId,
    expectedRevision: snapshot.revision,
    operationId: "first-noop",
    text: "A",
  };
  const first = await owner.write(firstInput);
  snapshot = first;
  for (let i = 0; i < 320; i++) {
    const previous = snapshot.revision;
    snapshot = await owner.write({
      documentId: snapshot.documentId,
      expectedRevision: previous,
      operationId: `noop-${i}`,
      text: "A",
    });
    assert.notEqual(snapshot.revision, previous);
    assert.match(snapshot.revision, /^[a-f0-9]{64}$/);
  }
  await assert.rejects(owner.write(firstInput), code("STALE_REVISION"));
  await assert.rejects(
    owner.verify(snapshot.documentId, first.receiptId),
    code("UNKNOWN_RECEIPT"),
  );
  assert.equal(
    (await owner.verify(snapshot.documentId, snapshot.receiptId)).revision,
    snapshot.revision,
  );
  assert.equal(await fs.readFile(file, "utf8"), "A");
});

test("ABA writes and observed external ABA changes never restore old revisions", async (t) => {
  const { owner, file } = await setup(t);
  const opened = await owner.open({ path: file, createSource: "A" });
  const otherBlock = await owner.open({ path: file, blockIndex: 1 });
  const b = await owner.write({
    documentId: opened.documentId,
    expectedRevision: opened.revision,
    operationId: "to-b",
    text: "B",
  });
  const a = await owner.write({
    documentId: otherBlock.documentId,
    expectedRevision: b.revision,
    operationId: "to-a",
    text: "A",
  });
  assert.notEqual(a.revision, opened.revision);
  assert.equal((await owner.inspect(opened.documentId)).revision, a.revision);
  await assert.rejects(
    owner.write({
      documentId: opened.documentId,
      expectedRevision: opened.revision,
      operationId: "stale-a",
      text: "C",
    }),
    code("STALE_REVISION"),
  );
  await fs.writeFile(file, "external");
  const external = await owner.inspect(opened.documentId);
  await fs.writeFile(file, "A");
  const restored = await owner.inspect(opened.documentId);
  assert.notEqual(restored.revision, a.revision);
  assert.notEqual(restored.revision, external.revision);
});

test("receipt retention has a byte budget for large draft autosaves", async (t) => {
  const { owner, file } = await setup(t);
  let snapshot = await owner.open({ path: file, createSource: "A" });
  const firstInput = {
    documentId: snapshot.documentId,
    expectedRevision: snapshot.revision,
    operationId: "large-first",
    text: "x".repeat(400_000),
  };
  const first = await owner.write(firstInput);
  snapshot = first;
  for (let i = 0; i < 12; i++) {
    snapshot = await owner.write({
      documentId: snapshot.documentId,
      expectedRevision: snapshot.revision,
      operationId: `large-${i}`,
      text: `${i}${"x".repeat(400_000)}`,
    });
  }
  await assert.rejects(
    owner.verify(snapshot.documentId, first.receiptId),
    code("UNKNOWN_RECEIPT"),
  );
  await assert.rejects(owner.write(firstInput), code("STALE_REVISION"));
  assert.equal(
    (await owner.verify(snapshot.documentId, snapshot.receiptId)).text,
    snapshot.text,
  );
});

test("release waits for pending saves and rejects later queued writes", async (t) => {
  let finish;
  let entered;
  const started = new Promise((resolve) => {
    entered = resolve;
  });
  const gate = new Promise((resolve) => {
    finish = resolve;
  });
  const { owner, file, root } = await setup(t, {
    ...fixture,
    async replaceDiagram(input) {
      entered();
      await gate;
      return fixture.replaceDiagram(input);
    },
  });
  const opened = await owner.open({ path: file, createSource: "A" });
  const saving = owner.write({
    documentId: opened.documentId,
    expectedRevision: opened.revision,
    operationId: "pending",
    source: "B",
  });
  await started;
  const releasing = owner.release(opened.documentId);
  const late = assert.rejects(
    owner.write({
      documentId: opened.documentId,
      expectedRevision: opened.revision,
      operationId: "late",
      text: "C",
    }),
    code("UNKNOWN_DOCUMENT"),
  );
  finish();
  await saving;
  await releasing;
  await late;
  const other = await Documents.create([root], async () => fixture);
  t.after(() => other.close());
  assert.equal((await other.open({ path: file })).text, "B");
});

test("abrupt owner exit leaves an actionable lock and never overwrites it", async (t) => {
  const { owner, root, file } = await setup(t);
  const moduleUrl = new URL("../dist/documents.js", import.meta.url).href;
  const child = spawn(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `import { Documents } from ${JSON.stringify(moduleUrl)}; const owner = await Documents.create([process.argv[1]], async () => ({ inspectDocument: async () => { throw new Error('unused'); } })); await owner.open({path: process.argv[2], createSource: 'A'}); process.exit(0);`,
      root,
      file,
    ],
    { stdio: "pipe" },
  );
  const [status] = await once(child, "exit");
  assert.equal(status, 0);
  const lock = await fs.readFile(`${file}.caldera-lock`, "utf8");
  const canonicalFile = await fs.realpath(file);
  await assert.rejects(
    owner.open({ path: file }),
    (error) =>
      error.code === "LOCKED" &&
      error.message.includes(`${canonicalFile}.caldera-lock`),
  );
  await owner.close();
  assert.equal(await fs.readFile(`${file}.caldera-lock`, "utf8"), lock);
  assert.equal(JSON.parse(lock).pid, child.pid);
});

test("a changed ownership token prevents writes and is preserved on release", async (t) => {
  const { owner, file } = await setup(t);
  const opened = await owner.open({ path: file, createSource: "A" });
  const foreign = JSON.stringify({ pid: process.pid, token: "another-owner" });
  await fs.writeFile(`${file}.caldera-lock`, foreign);
  await assert.rejects(
    owner.write({
      documentId: opened.documentId,
      expectedRevision: opened.revision,
      operationId: "lost-lock",
      text: "B",
    }),
    code("LOCK_LOST"),
  );
  await owner.release(opened.documentId);
  assert.equal(await fs.readFile(file, "utf8"), "A");
  assert.equal(await fs.readFile(`${file}.caldera-lock`, "utf8"), foreign);
});

test("an external change observed by a failed save expires the previous revision", async (t) => {
  let file;
  const result = await setup(t, {
    ...fixture,
    async replaceDiagram() {
      await fs.writeFile(file, "external");
      return { text: "B" };
    },
  });
  file = result.file;
  const opened = await result.owner.open({ path: file, createSource: "A" });
  await assert.rejects(
    result.owner.write({
      documentId: opened.documentId,
      expectedRevision: opened.revision,
      operationId: "observe-external",
      source: "B",
    }),
    code("STALE_REVISION"),
  );
  await fs.writeFile(file, "A");
  await assert.rejects(
    result.owner.write({
      documentId: opened.documentId,
      expectedRevision: opened.revision,
      operationId: "after-external-aba",
      text: "C",
    }),
    code("STALE_REVISION"),
  );
  assert.equal(await fs.readFile(file, "utf8"), "A");
});

test("real core preserves Markdown through 310 edits with block switching and reopen", async (t) => {
  const { owner, root } = await setup(t, await loadCore());
  const file = path.join(root, "working notes 🐕.md");
  const original =
    "# Notes\r\nProse stays here.\r\n\r\n```mermaid\r\nflowchart LR\r\n A-->B\r\n```\r\nBetween blocks.\r\n```mermaid\r\nflowchart TD\r\n C-->D\r\n```\r\nTail.\r\n";
  let opened = await owner.open({ path: file, createSource: original });
  const first = opened;
  const second = await owner.open({ path: file, blockIndex: 1 });
  for (let i = 0; i < 310; i++) {
    const handle = i % 2 ? second : first;
    opened = await owner.write({
      documentId: handle.documentId,
      expectedRevision: opened.revision,
      operationId: `real-${i}`,
      source: `flowchart LR\n Node${i}-->Finish\n`,
    });
    if (i % 50 === 0)
      assert.equal(
        (await owner.open({ path: file, blockIndex: i % 2 })).documentId,
        handle.documentId,
      );
  }
  const saved = await fs.readFile(file, "utf8");
  assert.ok(saved.startsWith("# Notes\r\nProse stays here.\r\n"));
  assert.ok(saved.includes("Between blocks.\r\n"));
  assert.ok(saved.endsWith("Tail.\r\n"));
  assert.ok(saved.includes("Node308-->Finish"));
  assert.ok(saved.includes("Node309-->Finish"));
  await owner.release(first.documentId);
  await owner.release(second.documentId);
  const reopened = await owner.open({ path: file, blockIndex: 1 });
  assert.equal(reopened.text, saved);
  assert.notEqual(reopened.revision, opened.revision);
});
