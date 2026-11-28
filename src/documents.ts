import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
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
const MAX_RECEIPT_BYTES = 8_000_000;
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
const hashText = (text: string) =>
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
type Operation = { payload: string; snapshot: Snapshot; bytes: number };
type PendingOperation = { payload: string; result: Promise<Snapshot> };
type FileVersion = {
  session: string;
  generation: number;
  hash: string;
};
export class Documents {
  private handles = new Map<string, Handle>();
  private pendingHandles = 0;
  private queues = new Map<string, Promise<unknown>>();
  private locks = new Map<string, string>();
  private operations = new Map<string, Operation>();
  private pendingOperations = new Map<string, PendingOperation>();
  private receiptBytes = 0;
  private versions = new Map<string, FileVersion>();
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
  get allowedRoots(): readonly string[] {
    return [...this.roots];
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
      fail("HANDLE_LIMIT", "Close a document before opening more files");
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
          `File is locked at ${target}.caldera-lock. Close its owner. If its process exited, inspect the lock and verify the recorded process is gone before manually removing it. Locks are never recovered by age.`,
        );
      throw error;
    }
  }
  private async unlock(target: string) {
    const token = this.locks.get(target);
    if (token === undefined) return;
    try {
      if ((await fs.readFile(`${target}.caldera-lock`, "utf8")) === token)
        await fs.unlink(`${target}.caldera-lock`);
    } catch (error) {
      if (!missing(error)) throw error;
    }
    this.locks.delete(target);
    this.versions.delete(target);
  }
  private async assertLock(target: string) {
    if (
      (await fs.readFile(`${target}.caldera-lock`, "utf8")) !==
      this.locks.get(target)
    )
      fail(
        "LOCK_LOST",
        "File ownership changed; close and reopen the document",
      );
  }
  // A file-session token prevents an expired retry from becoming valid again
  // after a no-op save or after the file returns to earlier bytes (ABA).
  private version(target: string, text: string, advance = false) {
    const hash = hashText(text);
    let version = this.versions.get(target);
    if (!version) {
      version = { session: randomUUID(), generation: 0, hash };
      this.versions.set(target, version);
    } else if (advance || version.hash !== hash) {
      version.generation++;
      version.hash = hash;
    }
    return hashText(`${version.session}:${version.generation}:${hash}`);
  }
  // Keep full snapshots only within the count and serialized string budgets.
  // Older retries still carry a stale file-session revision and cannot replay.
  private retain(id: string, payload: string, snapshot: Snapshot) {
    const bytes =
      (JSON.stringify(snapshot).length + payload.length + id.length) * 2;
    this.operations.set(id, { payload, snapshot, bytes });
    this.receiptBytes += bytes;
    while (
      this.operations.size > MAX_OPERATIONS ||
      this.receiptBytes > MAX_RECEIPT_BYTES
    ) {
      const oldest = this.operations.entries().next().value;
      if (!oldest) break;
      this.operations.delete(oldest[0]);
      this.receiptBytes -= oldest[1].bytes;
    }
  }
  private async read(target: string) {
    const file = await fs.open(
      target,
      constants.O_RDONLY | constants.O_NONBLOCK,
    );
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
      revision: this.version(handle.path, text),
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
      const existing = [...this.handles.values()].find(
        (handle) =>
          handle.path === target &&
          handle.blockIndex === (input.blockIndex ?? 0),
      );
      if (existing) {
        await this.assertLock(target);
        return this.snapshot(existing, await this.read(target));
      }
      if (this.handles.size + this.pendingHandles >= MAX_DOCUMENTS)
        fail("HANDLE_LIMIT", "Close a document before opening more documents");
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
        await this.assertLock(target);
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
      } catch (error) {
        if (
          ![...this.handles.values()].some((handle) => handle.path === target)
        )
          await this.unlock(target);
        throw error;
      } finally {
        this.pendingHandles--;
      }
    });
  }
  async inspect(documentId: string) {
    const handle = this.handle(documentId);
    return this.queue(handle.path, async () => {
      this.handle(documentId);
      await this.resolve(handle.path);
      await this.assertLock(handle.path);
      return this.snapshot(handle, await this.read(handle.path));
    });
  }
  async write(
    input: {
      documentId: string;
      expectedRevision: string;
      operationId: string;
    } & ({ source: string; text?: never } | { text: string; source?: never }),
  ) {
    const handle = this.handle(input.documentId);
    const payload = hashText(
      JSON.stringify({
        documentId: input.documentId,
        expectedRevision: input.expectedRevision,
        source: input.source,
        text: input.text,
      }),
    );
    const pending = this.pendingOperations.get(input.operationId);
    if (pending) {
      if (pending.payload !== payload)
        fail(
          "OPERATION_REUSED",
          "operationId was used with a different payload",
        );
      return pending.result;
    }
    if (this.pendingOperations.size >= MAX_OPERATIONS)
      fail("BUSY", "Too many pending saves; wait for them to finish");
    const action = this.queue(handle.path, async () => {
      this.handle(input.documentId);
      const existing = this.operations.get(input.operationId);
      if (existing) {
        if (existing.payload !== payload)
          fail(
            "OPERATION_REUSED",
            "operationId was used with a different payload",
          );
        return existing.snapshot;
      }
      await this.resolve(handle.path);
      await this.assertLock(handle.path);
      const before = await this.read(handle.path);
      const beforeHash = hashText(before);
      if (this.version(handle.path, before) !== input.expectedRevision)
        fail(
          "STALE_REVISION",
          "Revision is stale or its retry receipt expired; inspect the file before a new edit",
        );
      const text =
        input.text ??
        replacementSchema.parse(
          await (await this.core()).replaceDiagram({
            text: before,
            format: handle.format,
            blockIndex: handle.blockIndex,
            source: input.source,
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
        if ((await this.resolve(handle.path)) !== handle.path)
          fail("STALE_REVISION", "File path changed during save");
        const current = await this.read(handle.path);
        this.version(handle.path, current);
        if (hashText(current) !== beforeHash)
          fail("STALE_REVISION", "File changed during save");
        await this.assertLock(handle.path);
        await fs.rename(temporary, handle.path);
        this.version(handle.path, text, true);
        const saved = await this.read(handle.path);
        this.version(handle.path, saved);
        if (saved !== text)
          fail("SAVE_CONFLICT", "File changed after save; inspect it again");
        const snapshot = await this.snapshot(handle, saved, randomUUID());
        this.retain(input.operationId, payload, snapshot);
        return snapshot;
      } finally {
        await fs.rm(temporary, { force: true });
      }
    });
    const result = action.finally(() => {
      this.pendingOperations.delete(input.operationId);
    });
    this.pendingOperations.set(input.operationId, { payload, result });
    return result;
  }
  async release(
    documentId: string,
  ): Promise<{ documentId: string; closed: true }> {
    const handle = this.handle(documentId);
    return this.queue(handle.path, async () => {
      this.handle(documentId);
      if (
        ![...this.handles.values()].some(
          (other) =>
            other.path === handle.path && other.documentId !== documentId,
        )
      )
        await this.unlock(handle.path);
      this.handles.delete(documentId);
      for (const [id, operation] of this.operations) {
        if (operation.snapshot.documentId === documentId) {
          this.operations.delete(id);
          this.receiptBytes -= operation.bytes;
        }
      }
      return { documentId, closed: true };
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
          "Receipt expired or does not belong to this document; inspect the file before a new edit",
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
    await Promise.allSettled(
      [...this.locks.keys()].map((target) => this.unlock(target)),
    );
    this.handles.clear();
    this.operations.clear();
    this.pendingOperations.clear();
    this.receiptBytes = 0;
  }
}
