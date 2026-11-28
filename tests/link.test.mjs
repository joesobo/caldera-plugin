import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";

const helper = new URL("../skills/caldera/scripts/link.mjs", import.meta.url);
const run = (input, args = []) =>
  spawnSync(process.execPath, [fileURLToPath(helper), ...args], {
    input,
    encoding: "utf8",
  });
const payload = (link) => {
  const [, encoding, encoded] = new URL(link.trim()).hash.split(".");
  const bytes = Buffer.from(encoded, "base64url");
  /** @type {unknown} */
  const value = JSON.parse(
    (encoding === "d" ? inflateSync(bytes) : bytes).toString("utf8"),
  );
  assert.ok(
    value &&
      typeof value === "object" &&
      "version" in value &&
      "source" in value &&
      typeof value.source === "string",
  );
  return { version: value.version, source: value.source };
};

test("file and stdin preserve Unicode, BOM, comments, CRLF and final newlines", (t) => {
  const source =
    '\uFEFFflowchart LR\r\n%% café 日本語 🌿\r\nA["e\u0301"] --> B[Done]\r\n\r\n';
  const directory = mkdtempSync(join(tmpdir(), "caldera-link-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = join(directory, "diagram.mmd");
  writeFileSync(file, source);
  for (const args of [[], ["-"], [file], ["--compression", "none", file]]) {
    const result = run(source, args);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(payload(result.stdout), { version: 2, source });
    assert.equal(readFileSync(file, "utf8"), source);
  }
});

test("compression is deterministic and base URL query/hash are cleared", () => {
  const source = `flowchart LR\n%% ${"repeat ".repeat(1000)}\nA --> B\n`;
  const args = ["--base", "https://example.com/editor/?old=1#old"];
  const result = run(source, args);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, run(source, args).stdout);
  assert.match(
    result.stdout,
    /^https:\/\/example.com\/editor\/#caldera=2\.d\./,
  );
  assert.equal(payload(result.stdout).source, source);
});

test("failures print no URL and explain file-open fallback", () => {
  for (const [input, args] of [
    ["", []],
    [Buffer.from([0xff]), []],
    ["flowchart LR\nA\u0000B", []],
    [`flowchart LR\n${"a".repeat(50_000)}`, []],
    ["a".repeat(1_000_001), []],
    [`flowchart LR\n%% ${"x".repeat(13_000)}`, ["--compression", "none"]],
    ["# Note\n```mermaid\nflowchart LR\nA --> B\n```\n", []],
    ["flowchart LR\nA --> B", ["--base", "file:///tmp/editor"]],
    ["flowchart LR\nA --> B", ["--base", "https://user:pass@example.com"]],
    ["flowchart LR", ["--compression", "gzip"]],
    ["flowchart LR", ["--base"]],
    ["flowchart LR", ["--unknown"]],
    ["flowchart LR", ["missing.mmd"]],
    ["flowchart LR", ["notes.md"]],
  ]) {
    const result = run(input, args);
    assert.equal(result.status, 1, result.stderr);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /caldera:/);
    assert.match(
      result.stderr,
      /open it at https:\/\/calderacanvas.com using Open/,
    );
  }
});
