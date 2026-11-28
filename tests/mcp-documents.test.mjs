import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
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
test("no-op commits return a receipt with the same full-file hash", async (t) => {
  const { owner, file } = await setup(t);
  const opened = await owner.open({ path: file, createSource: "A" });
  const saved = await owner.write({
    documentId: opened.documentId,
    expectedRevision: opened.revision,
    operationId: "noop",
    text: "A",
  });
  assert.equal(saved.revision, opened.revision);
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
