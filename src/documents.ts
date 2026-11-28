import { createHash, randomUUID } from "node:crypto";
import * as fs from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { TextDecoder } from "node:util";
import {
  type Core,
  type Format,
  inspectionSchema,
  replacementSchema,
} from "./core.js";
export const MAX_BYTES = 1_000_000;
const MAX_DOCUMENTS = 64;
const MAX_OPERATIONS = 256;
export class DocumentError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
const fail = (code: string, message: string): never => {
  throw new DocumentError(code, message);
};
export const revision = (text: string) =>
  createHash("sha256").update(text).digest("hex");
function bounded(text: string) {
  if (!text.isWellFormed())
    fail("INVALID_TEXT", "Text contains an unpaired Unicode surrogate");
  if (Buffer.byteLength(text) > MAX_BYTES)
    fail("TOO_LARGE", `File exceeds ${MAX_BYTES} bytes`);
}
function inside(root: string, target: string) {
  const relative = path.relative(root, target);
  return (
    relative === "" ||
    (!relative.startsWith(`..${path.sep}`) &&
      relative !== ".." &&
      !path.isAbsolute(relative))
  );
}
function missing(error: unknown) {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}
export type Snapshot = {
  documentId: string;
  path: string;
  format: Format;
  text: string;
  revision: string;
  blockIndex: number;
  saveState: "saved";
  inspection?: unknown;
  receiptId?: string;
};
type Handle = {
  documentId: string;
  path: string;
  format: Format;
  blockIndex: number;
};
type Operation = { payload: string; snapshot: Snapshot };
export class Documents {
  private handles = new Map<string, Handle>();
  private pendingHandles = 0;
  private queues = new Map<string, Promise<unknown>>();
  private locks = new Map<string, string>();
  private operations = new Map<string, Operation>();
  private operationPayloads = new Map<string, string>();
  private closing = false;
  private constructor(
    private roots: string[],
    private core: () => Promise<Core>,
  ) {}
  static async create(roots: string[], core: () => Promise<Core>) {
    if (!roots.length)
      fail("ROOT_REQUIRED", "Supply at least one --root absolute directory");
    const canonical = await Promise.all(
      roots.map(async (root) => {
        if (!path.isAbsolute(root))
          fail("INVALID_ROOT", "Roots must be absolute");
        const resolved = await fs.realpath(root);
        if (
          resolved === path.parse(resolved).root ||
          resolved === (await fs.realpath(homedir()))
        )
          fail("INVALID_ROOT", "Use a specific project directory as root");
        if (!(await fs.stat(resolved)).isDirectory())
          fail("INVALID_ROOT", "Root must be a directory");
        return resolved;
      }),
    );
    return new Documents(canonical, core);
  }
  private async resolve(input: string) {
    if (!path.isAbsolute(input))
      fail("INVALID_PATH", "File path must be absolute");
    const target = path.resolve(input);
    let canonical: string;
    try {
      canonical = await fs.realpath(target);
    } catch (error) {
      if (!missing(error)) throw error;
      canonical = path.join(
        await fs.realpath(path.dirname(target)),
        path.basename(target),
      );
    }
    if (!this.roots.some((root) => inside(root, canonical)))
      fail("OUTSIDE_ROOT", "Resolved path is outside allowed roots");
    return canonical;
  }
  private queue<T>(target: string, action: () => Promise<T>): Promise<T> {
    if (this.closing)
      return Promise.reject(
        new DocumentError("CLOSED", "Document owner is closing"),
      );
    const previous = this.queues.get(target) ?? Promise.resolve();
    const next = previous.catch(() => {}).then(action);
    this.queues.set(target, next);
    void next
      .finally(() => {
        if (this.queues.get(target) === next) this.queues.delete(target);
      })
      .catch(() => {});
    return next;
  }
  private async lock(target: string) {
    if (this.locks.has(target)) return;
    if (this.locks.size >= MAX_DOCUMENTS)
      fail("HANDLE_LIMIT", "Restart the session to open more files");
    const token = JSON.stringify({ pid: process.pid, token: randomUUID() });
    this.locks.set(target, token);
    try {
      await fs.writeFile(`${target}.caldera-lock`, token, {
        flag: "wx",
        mode: 0o600,
      });
    } catch (error) {
      this.locks.delete(target);
      if (error instanceof Error && "code" in error && error.code === "EEXIST")
        fail(
          "LOCKED",
          "Another owner or an unrecovered lock holds this file; close its owner and inspect the lock before manual recovery",
        );
      throw error;
    }
  }
  private async read(target: string) {
    const file = await fs.open(target, "r");
    try {
      const stat = await file.stat();
      if (!stat.isFile()) fail("INVALID_FILE", "Path must be a regular file");
      if (stat.size > MAX_BYTES) fail("TOO_LARGE", "File exceeds byte limit");
      const buffer = Buffer.alloc(MAX_BYTES + 1);
      let bytesRead = 0;
      while (bytesRead < buffer.length) {
        const chunk = await file.read(
          buffer,
          bytesRead,
          buffer.length - bytesRead,
          bytesRead,
        );
        if (chunk.bytesRead === 0) break;
        bytesRead += chunk.bytesRead;
      }
      const bytes = buffer.subarray(0, bytesRead);
      if (bytes.length > MAX_BYTES)
        fail("TOO_LARGE", "File exceeds byte limit");
      return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
        bytes,
      );
    } finally {
      await file.close();
    }
  }
  private handle(id: string) {
    const handle = this.handles.get(id);
    if (!handle) return fail("UNKNOWN_DOCUMENT", "Open the document first");
    return handle;
  }
  private async snapshot(
    handle: Handle,
    text: string,
    receiptId?: string,
  ): Promise<Snapshot> {
    let inspection: unknown;
    try {
      inspection = inspectionSchema.parse(
        await (await this.core()).inspectDocument({
          text,
          format: handle.format,
          blockIndex: handle.blockIndex,
        }),
      );
    } catch (error) {
      inspection = {
        error: error instanceof Error ? error.message : "Inspection failed",
      };
    }
    return {
      ...handle,
      text,
      revision: revision(text),
      saveState: "saved",
      inspection,
      ...(receiptId ? { receiptId } : {}),
    };
  }
  async open(input: {
    path: string;
    createSource?: string | undefined;
    blockIndex?: number | undefined;
  }) {
    const target = await this.resolve(input.path);
    return this.queue(target, async () => {
      if (this.handles.size + this.pendingHandles >= MAX_DOCUMENTS)
        fail("HANDLE_LIMIT", "Restart the session to open more documents");
      this.pendingHandles++;
      try {
        const extension = path.extname(target).toLowerCase();
        const format: Format =
          extension === ".md" || extension === ".markdown"
            ? "markdown"
            : extension === ".mmd" || extension === ".mermaid"
              ? "mermaid"
              : fail(
                  "UNSUPPORTED_FORMAT",
                  "Use .mmd, .mermaid, .md or .markdown",
                );
        await this.lock(target);
        const handle: Handle = {
          documentId: randomUUID(),
          path: target,
          format,
          blockIndex: input.blockIndex ?? 0,
        };
        let text: string;
        try {
          text = await this.read(target);
        } catch (error) {
          if (!missing(error) || input.createSource === undefined) throw error;
          text = input.createSource;
          bounded(text);
          await this.resolve(target);
          await fs.writeFile(target, text, { flag: "wx", mode: 0o600 });
          text = await this.read(target);
        }
        this.handles.set(handle.documentId, handle);
        return await this.snapshot(handle, text);
      } finally {
        this.pendingHandles--;
      }
    });
  }
  async inspect(documentId: string) {
    const handle = this.handle(documentId);
    return this.queue(handle.path, async () => {
      await this.resolve(handle.path);
      return this.snapshot(handle, await this.read(handle.path));
    });
  }
  async write(input: {
    documentId: string;
    expectedRevision: string;
    operationId: string;
    source?: string;
    text?: string;
  }) {
    const handle = this.handle(input.documentId);
    const payload = JSON.stringify({
      documentId: input.documentId,
      expectedRevision: input.expectedRevision,
      source: input.source,
      text: input.text,
    });
    const reserved = this.operationPayloads.get(input.operationId);
    if (reserved !== undefined && reserved !== payload)
      fail("OPERATION_REUSED", "operationId was used with a different payload");
    if (reserved === undefined && this.operationPayloads.size >= MAX_OPERATIONS)
      fail("OPERATION_LIMIT", "Restart the session before further writes");
    this.operationPayloads.set(input.operationId, payload);
    return this.queue(handle.path, async () => {
      const existing = this.operations.get(input.operationId);
      if (existing) {
        if (existing.payload !== payload)
          fail(
            "OPERATION_REUSED",
            "operationId was used with a different payload",
          );
        return existing.snapshot;
      }
      if (this.operations.size >= MAX_OPERATIONS)
        fail("OPERATION_LIMIT", "Restart the session before further writes");
      await this.resolve(handle.path);
      const before = await this.read(handle.path);
      if (revision(before) !== input.expectedRevision)
        fail("STALE_REVISION", "File changed; inspect it before editing");
      const text =
        input.text ??
        replacementSchema.parse(
          await (await this.core()).replaceDiagram({
            text: before,
            format: handle.format,
            blockIndex: handle.blockIndex,
            source: input.source ?? "",
          }),
        ).text;
      bounded(text);
      const temporary = path.join(
        path.dirname(handle.path),
        `.${path.basename(handle.path)}.${randomUUID()}.tmp`,
      );
      try {
        const mode = (await fs.stat(handle.path)).mode & 0o777;
        await fs.writeFile(temporary, text, { flag: "wx", mode });
        const file = await fs.open(temporary, "r+");
        try {
          await file.sync();
        } finally {
          await file.close();
        }
        if (
          (await this.resolve(handle.path)) !== handle.path ||
          revision(await this.read(handle.path)) !== input.expectedRevision
        )
          fail("STALE_REVISION", "File changed during save");
        await fs.rename(temporary, handle.path);
        const saved = await this.read(handle.path);
        if (saved !== text)
          fail("SAVE_CONFLICT", "File changed after save; inspect it again");
        const snapshot = await this.snapshot(handle, saved, randomUUID());
        this.operations.set(input.operationId, { payload, snapshot });
        return snapshot;
      } finally {
        await fs.rm(temporary, { force: true });
      }
    });
  }
  async verify(documentId: string, receiptId?: string) {
    const snapshot = await this.inspect(documentId);
    if (receiptId) {
      const operation = [...this.operations.values()].find(
        (item) =>
          item.snapshot.receiptId === receiptId &&
          item.snapshot.documentId === documentId,
      );
      if (!operation)
        return fail(
          "UNKNOWN_RECEIPT",
          "Receipt does not belong to this document",
        );
      if (operation.snapshot.revision !== snapshot.revision)
        fail("STALE_RECEIPT", "File differs from the saved receipt");
      return { ...snapshot, receiptId };
    }
    return snapshot;
  }
  async close() {
    this.closing = true;
    await Promise.allSettled([...this.queues.values()]);
    for (const [target, token] of this.locks) {
      try {
        if ((await fs.readFile(`${target}.caldera-lock`, "utf8")) === token)
          await fs.unlink(`${target}.caldera-lock`);
      } catch {}
    }
    this.locks.clear();
  }
}
