const { daily, ingest } = require("./intake.cjs");
const http = require("node:http");
const { randomBytes, createHash, randomUUID } = require("node:crypto");
const digest = (key) => createHash("sha256").update(key).digest("hex");
function agent(store, refresh, port = 0, onAdded) {
  let local;
  const list = () => [
    ...(store.get("grants") || []),
    ...(local ? [local] : []),
  ];
  const server = http.createServer(async (req, res) => {
    function send(status, body) {
      res.writeHead(status, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(body));
    }
    const host = "127.0.0.1:" + server.address().port;
    if (
      req.headers.host !== host ||
      req.headers.origin !== undefined ||
      req.headers["sec-fetch-site"]
    )
      return send(403, { error: "仅支持本机客户端" });
    function auth() {
      const bearer = req.headers.authorization || "";
      return bearer.startsWith("Bearer ")
        ? list().find((g) => g.hash === digest(bearer.slice(7)))
        : null;
    }
    const g = auth();
    if (!g) return send(401, { error: "授权无效或已撤销" });
    if (req.method === "GET" && req.url === "/v1/daily")
      return send(200, daily(store.get("library")));
    if (req.method === "GET" && req.url === "/v1/items") {
      if (!g.read) return send(403, { error: "未授权读取" });
      return send(200, { version: 1, items: store.publicRows() });
    }
    if (req.method !== "POST" || req.url !== "/v1/items")
      return send(404, { error: "未知操作" });
    if (req.headers["content-type"]?.split(";")[0] !== "application/json")
      return send(415, { error: "需要 application/json" });
    try {
      let size = 0;
      const parts = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 2 * 1024 * 1024) return send(413, { error: "超过 2 MiB" });
        parts.push(chunk);
      }
      const raw = Buffer.concat(parts).toString("utf8");
      if (auth()?.id !== g.id) return send(401, { error: "授权已撤销" });
      const batch = JSON.parse(raw);
      const result = ingest(store, g, batch);
      send(200, result);
      if (result.queued || result.added || result.updates) refresh();
      if (result.added && onAdded)
        onAdded(
          batch.items.map((x) => x.id),
          g.id,
        );
    } catch (e) {
      send(400, {
        error: e instanceof SyntaxError ? "JSON 解析失败" : e.message,
      });
    }
  });
  server.requestTimeout = 15000;
  return {
    localPublisher: (token) => {
      if (!token) store.set("localAutoCollect", false);
      local = token
        ? {
            id: "local-cli",
            name: "Mac 供稿接口",
            hash: digest(token),
            read: false,
            trusted: store.get("localAutoCollect") === true,
            update: false,
          }
        : undefined;
    },
    setLocalAutoCollect(enabled) {
      if (!local) throw Error("请先启用 Mac 供稿接口");
      store.set("localAutoCollect", enabled === true);
      local.trusted = enabled === true;
    },
    info: () => ({
      url: server.listening
        ? "http://127.0.0.1:" + server.address().port + "/v1/items"
        : "",
      grants: list().map(({ hash, ...g }) => g),
    }),
    start: () =>
      new Promise((resolve, reject) => {
        if (server.listening) return resolve();
        server.once("error", reject);
        server.listen(port, "127.0.0.1", () => {
          server.removeListener("error", reject);
          resolve();
        });
      }),
    grant: (name, read, trusted = false, update = false) => {
      if (!name.trim() || name.length > 60) throw Error("请填写有效名称");
      const token = randomBytes(32).toString("base64url");
      store.set("grants", [
        ...(store.get("grants") || []),
        {
          id: randomUUID(),
          name: name.trim(),
          read: read === true,
          trusted: trusted === true,
          update: update === true,
          hash: digest(token),
        },
      ]);
      return token;
    },
    revoke: (id) =>
      store.set(
        "grants",
        (store.get("grants") || []).filter((g) => g.id !== id),
      ),
    stop: () => {
      local = undefined;
      if (server.listening) {
        server.close();
        server.closeAllConnections();
      }
    },
  };
}
module.exports = { agent };
