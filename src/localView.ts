import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { vendorUrl } from "./core.js";
import { DocumentError, type Documents, MAX_BYTES } from "./documents.js";
import {
  commitInputSchema,
  commitSchema,
  inspectSchema,
  toolResult,
} from "./toolProtocol.js";

const MAX_VIEWS = 64;
const LIFETIME = 8 * 60 * 60 * 1000;
const BODY_LIMIT = MAX_BYTES * 6 + 4096;
const secret = () => randomBytes(32).toString("hex");
type ListenerState =
  | { status: "idle" }
  | { status: "starting"; ready: Promise<string> }
  | { status: "listening"; origin: string }
  | { status: "closed"; finished: Promise<void> };

type View = {
  documentId: string;
  bootstrap: string | undefined;
  session: string;
  expires: number;
};
const shell = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Caldera local editor</title><style>html,body{margin:0;height:100%;font:14px system-ui;background:#fafafa}#status{padding:12px}iframe{border:0;width:100%;height:100%;display:block}</style><p id="status">Connecting to the local Caldera session…</p><script type="module" src="./bridge.js"></script></html>`;

export class LocalViews {
  private views = new Map<string, View>();
  private listener: ListenerState = { status: "idle" };
  private http = createServer((req, res) => {
    void this.handle(req, res);
  });
  constructor(private documents: Documents) {}
  private prune() {
    for (const [id, view] of this.views)
      if (view.expires <= Date.now()) this.views.delete(id);
  }
  private requireOpen() {
    if (this.listener.status === "closed")
      throw new DocumentError("CLOSED", "Local view owner is closed");
  }
  async open(documentId: string) {
    this.requireOpen();
    await this.documents.inspect(documentId);
    this.requireOpen();
    this.prune();
    let entry = [...this.views].find(
      ([, view]) => view.documentId === documentId,
    );
    if (!entry) {
      if (this.views.size >= MAX_VIEWS)
        throw new DocumentError(
          "VIEW_LIMIT",
          "Close a document before opening more views",
        );
      entry = [
        secret(),
        {
          documentId,
          bootstrap: secret(),
          session: secret(),
          expires: Date.now() + LIFETIME,
        },
      ];
      this.views.set(...entry);
    }
    const [id, view] = entry;
    // Each explicit request can authenticate a new browser; existing tabs keep their session.
    view.bootstrap = secret();
    const origin = await this.listen();
    this.requireOpen();
    return {
      documentId,
      url: `${origin}/view/${id}/#${view.bootstrap}`,
      expiresAt: new Date(view.expires).toISOString(),
      message:
        "Open this link on the machine running Caldera MCP. It stays connected to this document until closed, expiry, or the MCP connection ends. Use Refresh in the editor to read agent edits.",
    };
  }
  invalidate(documentId: string) {
    for (const [id, view] of this.views)
      if (view.documentId === documentId) this.views.delete(id);
  }
  private async listen(): Promise<string> {
    if (this.listener.status === "closed")
      throw new DocumentError("CLOSED", "Local view owner is closed");
    if (this.listener.status === "listening") return this.listener.origin;
    if (this.listener.status === "idle") {
      const ready = new Promise<string>((resolve, reject) => {
        const onError = (error: Error) => {
          this.http.removeListener("listening", onListening);
          reject(error);
        };
        const onListening = () => {
          this.http.removeListener("error", onError);
          const address = this.http.address();
          if (!address || typeof address === "string")
            return reject(new Error("Local listener unavailable"));
          resolve(`http://127.0.0.1:${address.port}`);
        };
        this.http.once("error", onError);
        try {
          this.http.listen(0, "127.0.0.1", onListening);
        } catch (error) {
          this.http.removeListener("error", onError);
          this.http.removeListener("listening", onListening);
          reject(error);
        }
      });
      this.listener = { status: "starting", ready };
    }
    const starting = this.listener;
    try {
      const origin = await starting.ready;
      if (this.listener === starting)
        this.listener = { status: "listening", origin };
      return origin;
    } catch (error) {
      if (this.listener === starting) this.listener = { status: "idle" };
      throw error;
    }
  }
  close(): Promise<void> {
    if (this.listener.status === "closed") return this.listener.finished;
    const listener = this.listener;
    this.views.clear();
    const finished = (async () => {
      if (listener.status === "idle") return;
      if (listener.status === "starting") await listener.ready.catch(() => {});
      this.http.closeAllConnections();
      await new Promise<void>((resolve) => this.http.close(() => resolve()));
    })();
    this.listener = { status: "closed", finished };
    return finished;
  }
  private isActive(id: string, view: View) {
    return this.views.get(id) === view && view.expires > Date.now();
  }
  private async body(req: IncomingMessage): Promise<unknown> {
    if (!req.headers["content-type"]?.startsWith("application/json"))
      throw new Error("Expected JSON");
    let size = 0;
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      size += chunk.length;
      if (size > BODY_LIMIT) throw new Error("Request too large");
      chunks.push(chunk);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  }
  private async handle(req: IncomingMessage, res: ServerResponse) {
    const reply = (
      status: number,
      body: string,
      type = "text/plain; charset=utf-8",
    ) => {
      res.writeHead(status, { "Content-Type": type });
      res.end(body);
    };
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; frame-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    );
    try {
      const origin =
        this.listener.status === "listening" ? this.listener.origin : undefined;
      if (!origin || req.headers.host !== new URL(origin).host)
        return reply(403, "Forbidden host");
      if (req.headers.origin !== undefined && req.headers.origin !== origin)
        return reply(403, "Forbidden origin");
      if (
        req.headers["sec-fetch-site"] &&
        !["same-origin", "none"].includes(String(req.headers["sec-fetch-site"]))
      )
        return reply(403, "Forbidden site");
      const match =
        /^\/view\/([a-f0-9]{64})\/(|bridge\.js|bootstrap|app|tool)$/.exec(
          req.url ?? "",
        );
      this.prune();
      const id = match?.[1];
      const view = id ? this.views.get(id) : undefined;
      if (!match || !id || !view) return reply(404, "View expired or closed");
      const route = match[2];
      if (req.method === "GET" && route === "")
        return reply(200, shell, "text/html; charset=utf-8");
      if (req.method === "GET" && route === "bridge.js")
        return reply(
          200,
          await readFile(new URL("./local-view.js", import.meta.url), "utf8"),
          "text/javascript; charset=utf-8",
        );
      if (req.method === "POST" && req.headers.origin !== origin)
        return reply(403, "Origin required");
      if (req.method === "POST" && route === "bootstrap") {
        const payload = await this.body(req);
        if (!this.isActive(id, view))
          return reply(404, "View expired or closed");
        if (
          !view.bootstrap ||
          !payload ||
          typeof payload !== "object" ||
          !("token" in payload) ||
          payload.token !== view.bootstrap
        )
          return reply(403, "Invalid capability");
        view.bootstrap = undefined;
        res.setHeader(
          "Set-Cookie",
          `caldera=${view.session}; HttpOnly; SameSite=Strict; Path=/view/${id}/; Max-Age=${Math.floor((view.expires - Date.now()) / 1000)}`,
        );
        return reply(200, "{}", "application/json");
      }
      if (
        !req.headers.cookie
          ?.split(";")
          .some((cookie) => cookie.trim() === `caldera=${view.session}`)
      )
        return reply(403, "Authentication required");
      if (req.method === "GET" && route === "app")
        return reply(
          200,
          JSON.stringify({
            documentId: view.documentId,
            html: await readFile(vendorUrl("mcp-app.html"), "utf8"),
          }),
          "application/json",
        );
      if (req.method === "POST" && route === "tool") {
        const payload = await this.body(req);
        if (!this.isActive(id, view))
          return reply(404, "View expired or closed");
        if (
          !payload ||
          typeof payload !== "object" ||
          !("name" in payload) ||
          !("arguments" in payload)
        )
          return reply(400, "Invalid tool call");
        if (
          payload.name !== "caldera_inspect" &&
          payload.name !== "caldera_commit"
        )
          return reply(403, "Tool unavailable");
        const args = (
          payload.name === "caldera_inspect" ? inspectSchema : commitInputSchema
        ).safeParse(payload.arguments);
        if (!args.success) return reply(400, "Invalid tool arguments");
        if (args.data.documentId !== view.documentId)
          return reply(403, "Document unavailable");
        const result = await toolResult(() =>
          payload.name === "caldera_inspect" || "checkOnly" in args.data
            ? this.documents.inspect(view.documentId)
            : this.documents.write(commitSchema.parse(args.data)),
        );
        return reply(200, JSON.stringify(result), "application/json");
      }
      return reply(405, "Method unavailable");
    } catch {
      if (!res.headersSent) reply(400, "Local view request failed");
      else res.end();
    }
  }
}
