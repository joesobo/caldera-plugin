import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const source = process.argv[2];
if (!source || process.argv.length !== 3)
  throw new Error(
    "Usage: node scripts/import-editor.mjs /absolute/path/to/caldera/.caldera/mcp-app",
  );
const input = path.resolve(source);
const output = fileURLToPath(new URL("../vendor/", import.meta.url));
const metadata = JSON.parse(
  await readFile(path.join(input, "build.json"), "utf8"),
);
if (
  metadata.sourceDirty !== false ||
  !/^[a-f0-9]{40}$/.test(metadata.sourceCommit ?? "")
) {
  throw new Error(
    "Build from a clean committed Caldera checkout before importing",
  );
}
const names = new Map([
  ["editor.html", "mcp-app.html"],
  ["core.mjs", "core.mjs"],
]);
const contents = new Map();
const artifacts = [];
for (const [name, destination] of names) {
  const bytes = await readFile(path.join(input, name));
  const hash = createHash("sha256").update(bytes).digest("hex");
  const declared = metadata.artifacts?.find((item) => item.name === name);
  if (declared?.sha256 !== hash || declared?.bytes !== bytes.length)
    throw new Error(`Artifact integrity mismatch: ${name}`);
  if (name === "editor.html" && bytes.length > 10 * 1024 * 1024)
    throw new Error("Editor exceeds 10 MiB host limit");
  contents.set(destination, bytes);
  artifacts.push({ name: destination, bytes: bytes.length, sha256: hash });
}
for (const name of [
  "LICENSE",
  "MCP-CLIENT-LICENSE.txt",
  "MCP-CORE-LICENSE.txt",
  "MCP-LICENSE.txt",
  "THIRD_PARTY_NOTICES.md",
  "README.md",
]) {
  const content = await readFile(path.join(input, name));
  contents.set(
    name,
    name === "README.md"
      ? content
          .toString()
          .replaceAll("editor.html", "mcp-app.html")
          .replaceAll("build.json", "metadata.json")
      : content,
  );
}
await mkdir(output, { recursive: true });
for (const [name, content] of contents)
  await writeFile(path.join(output, name), content);
await writeFile(
  path.join(output, "metadata.json"),
  `${JSON.stringify({ ...metadata, artifacts }, null, 2)}\n`,
);
console.log(
  `Imported Caldera ${metadata.sourceCommit}: ${artifacts.map((item) => `${item.name} ${item.bytes} bytes`).join(", ")}`,
);
