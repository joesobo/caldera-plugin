import {
  AppBridge,
  PostMessageTransport,
} from "@modelcontextprotocol/ext-apps/app-bridge";

const status = document.getElementById("status");
async function request(route: string, body?: unknown) {
  const response = await fetch(
    new URL(route, location.href),
    body === undefined
      ? {}
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
  );
  if (!response.ok)
    throw new Error(
      "Local view expired, closed, or disconnected. Ask the agent for a new caldera_view link.",
    );
  return response;
}
async function main() {
  const token = location.hash.slice(1);
  history.replaceState(null, "", location.pathname);
  if (token)
    await request("bootstrap", { token }).catch(() => {
      /* A previously consumed link can reuse its browser session. */
    });
  const { html: app, documentId } = await (await request("app")).json();
  const iframe = document.createElement("iframe");
  iframe.title = "Caldera diagram editor";
  iframe.sandbox.add("allow-scripts", "allow-downloads");
  document.body.append(iframe);
  const bridge = new AppBridge(
    null,
    { name: "Caldera local view", version: "1" },
    { serverTools: {} },
  );
  bridge.oncalltool = async (params) => {
    if (
      (params.name !== "caldera_inspect" && params.name !== "caldera_commit") ||
      params.arguments?.documentId !== documentId
    )
      throw new Error("This view can only inspect or save its open document");
    return (await request("tool", params)).json();
  };
  bridge.oninitialized = async () => {
    const result = await (
      await request("tool", {
        name: "caldera_inspect",
        arguments: { documentId },
      })
    ).json();
    await bridge.sendToolInput({ arguments: { documentId } });
    await bridge.sendToolResult(result);
    status?.remove();
  };
  const target = iframe.contentWindow;
  if (!target) throw new Error("Editor frame is unavailable");
  await bridge.connect(new PostMessageTransport(target, target));
  iframe.srcdoc = app;
}
void main().catch((error: unknown) => {
  if (status)
    status.textContent =
      error instanceof Error ? error.message : "Could not open local view";
});
