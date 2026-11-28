#!/usr/bin/env node
import { createReadStream } from "node:fs";
import { deflateSync } from "node:zlib";

// Wire limits from Caldera's shareLinks, localFileTypes and sourceLimits.
const MAX_BYTES = 1_000_000;
const MAX_SOURCE_LENGTH = 50_000;
const MAX_URL_LENGTH = 16_000;
const FALLBACK =
  "Keep the source file and open it at https://calderacanvas.com using Open. Snapshot edits do not update the original file.";
const HELP = `Usage: node link.mjs [--base https://calderacanvas.com/] [--compression auto|none] [FILE|-]
Read UTF-8 Mermaid source from FILE or stdin. Print one independent snapshot URL.
Markdown notes must be opened as files in Caldera to preserve their surrounding text.
The helper requires Node.js 22 or later. It prints the link without uploading
data, opening a browser or changing the source.`;

function options(args) {
  let base = "https://calderacanvas.com/";
  let compression = "auto";
  let file;
  let literal = false;
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (!literal && arg === "--") {
      literal = true;
    } else if (!literal && (arg === "--base" || arg === "--compression")) {
      const value = args[++index];
      if (!value || value.startsWith("--"))
        throw new Error(`Missing value for ${arg}.`);
      if (arg === "--base") base = value;
      else compression = value;
    } else if (!literal && arg.startsWith("-") && arg !== "-") {
      throw new Error(`Unknown option: ${arg}. Use --help for usage.`);
    } else {
      if (file !== undefined)
        throw new Error("Provide one source file or stdin.");
      file = arg;
    }
  }
  if (compression !== "auto" && compression !== "none")
    throw new Error("Compression must be auto or none.");
  const url = new URL(base);
  if (
    !["https:", "http:"].includes(url.protocol) ||
    !url.hostname ||
    url.username ||
    url.password
  )
    throw new Error("Base must be an HTTP(S) URL without credentials.");
  url.search = "";
  url.hash = "";
  return { url, compression, file };
}

async function readInput(file) {
  if (file && file !== "-") {
    if (/\.(?:md|markdown)$/i.test(file))
      throw new Error("Markdown notes use Caldera's file-open workflow.");
    // Bound file reads as well as pipes before retaining the whole source.
    return boundedInput(createReadStream(file));
  }
  if (process.stdin.isTTY)
    throw new Error("Provide a Mermaid file or pipe UTF-8 source on stdin.");
  return boundedInput(process.stdin);
}

async function boundedInput(stream) {
  const chunks = [];
  let size = 0;
  for await (const chunk of stream) {
    size += chunk.length;
    if (size > MAX_BYTES) throw new Error("Input exceeds 1,000,000 bytes.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function main() {
  if (process.argv.length === 3 && process.argv[2] === "--help") {
    process.stdout.write(`${HELP}\n`);
    return;
  }
  const { url, compression, file } = options(process.argv.slice(2));
  const input = await readInput(file);
  const source = new TextDecoder("utf-8", {
    fatal: true,
    ignoreBOM: true,
  }).decode(input);
  if (!source.trim()) throw new Error("Source is empty.");
  if (/^\s*(?:```|~~~|#\s)/m.test(source))
    throw new Error(
      "Pass raw Mermaid source. Open Markdown notes as files in Caldera.",
    );
  for (const character of source) {
    const code = character.charCodeAt(0);
    if ((code < 32 && ![9, 10, 12, 13].includes(code)) || code === 127)
      throw new Error("Source contains binary control characters.");
  }
  if (source.length > MAX_SOURCE_LENGTH)
    throw new Error("Source exceeds the 50,000-character link budget.");
  const raw = Buffer.from(JSON.stringify({ version: 2, source }), "utf8");
  if (raw.length > MAX_BYTES)
    throw new Error("Decoded snapshot exceeds 1,000,000 bytes.");
  const compressed = compression === "auto" ? deflateSync(raw) : raw;
  const useCompressed = compressed.length < raw.length;
  url.hash = `caldera=2.${useCompressed ? "d" : "j"}.${(useCompressed ? compressed : raw).toString("base64url")}`;
  if (url.href.length > MAX_URL_LENGTH)
    throw new Error("Snapshot URL exceeds 16,000 characters.");
  process.stdout.write(`${url.href}\n`);
}

main().catch((error) => {
  process.stderr.write(
    `caldera: ${error instanceof Error ? error.message : String(error)}\n${FALLBACK}\n`,
  );
  process.exitCode = 1;
});
