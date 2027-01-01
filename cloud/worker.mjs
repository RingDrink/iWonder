import { handleMcp } from "./mcp.mjs";
import schema from "../desktop/schema.cjs";
const { bundle } = schema;
const ID = /^[a-f0-9]{32}$/,
  HASH = /^[a-f0-9]{64}$/;
const encoder = new TextEncoder();
const sha = async (s) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(s)))]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
const result = (data, status = 200) =>
  Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
    },
  });
const error = (status, msg) => result({ error: msg }, status);
const parseRoute = (path) =>
  path.match(
    /^\/v1\/([0-9a-f]{32})\/(create|join|sync|grant|revoke|items|daily|status|mcp)$/,
  );
export default {
  async fetch(req, env) {
    if (req.method === "OPTIONS")
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Headers": "Authorization, Content-Type",
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Max-Age": "300",
        },
      });
    const path = new URL(req.url).pathname,
      m = parseRoute(path);
    if (!m) return error(404, "无此接口");
    const stub = env.ROOMS.get(env.ROOMS.idFromName(m[1]));
    return stub.fetch(req);
  },
};
export class Workspace {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.sql = ctx.storage.sql;
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS entries(k TEXT PRIMARY KEY,v TEXT NOT NULL)",
    );
  }
  get(k) {
    const row = [...this.sql.exec("SELECT v FROM entries WHERE k=?", k)][0];
    return row ? JSON.parse(row.v) : null;
  }
  set(k, v) {
    this.sql.exec(
      "INSERT OR REPLACE INTO entries(k,v) VALUES (?,?)",
      k,
      JSON.stringify(v),
    );
  }
  del(k) {
    this.sql.exec("DELETE FROM entries WHERE k=?", k);
  }
  read(k) {
    const n = this.get(k + ".count") || 0;
    let data = "";
    for (let i = 0; i < n; i++) data += this.get(k + "." + i);
    return data;
  }
  write(k, data) {
    const old = this.get(k + ".count") || 0,
      n = Math.ceil(data.length / 120000);
    for (let i = 0; i < n; i++)
      this.set(k + "." + i, data.slice(i * 120000, (i + 1) * 120000));
    for (let i = n; i < old; i++) this.del(k + "." + i);
    this.set(k + ".count", n);
  }
  async fetch(req) {
    try {
      const route = parseRoute(new URL(req.url).pathname)?.[2];
      if (!route) return error(404, "无此操作");
      const bearer = req.headers.get("Authorization") || "";
      if (
        !bearer.startsWith("Bearer ") ||
        bearer.length < 25 ||
        bearer.length > 520
      )
        return error(401, "需要有效的令牌");
      const digest = await sha(bearer.slice(7));
      const post = req.method === "POST";
      const admin =
        route === "create" &&
        this.env.REGISTER_TOKEN &&
        this.env.REGISTER_TOKEN.length >= 24 &&
        digest === (await sha(this.env.REGISTER_TOKEN));
      if (
        !admin &&
        !this.get("grants")?.some(
          (g) => g.hash === digest && (!g.expires || g.expires > Date.now()),
        )
      )
        return error(401, "连接已失效或授权已撤销");
      if (!["POST", "GET"].includes(req.method))
        return error(405, "请求方法错误");
      if (route === "mcp") {
        if (!post)
          return new Response(null, {
            status: 405,
            headers: { Allow: "POST" },
          });
        if (
          req.headers.get("Origin") &&
          req.headers.get("Origin") !== new URL(req.url).origin
        )
          return error(403, "请使用 MCP 客户端");
        if (
          !this.get("grants")?.some(
            (g) => g.hash === digest && g.type === "agent",
          )
        )
          return error(403, "仅限 Agent 令牌");
        return await handleMcp(req, (route, post, body) =>
          this.ctx.storage.transactionSync(() =>
            this.process({ route, post, body, digest, admin: false }),
          ),
        );
      }
      let body = {};
      if (post) {
        if (
          req.headers.get("Content-Type")?.split(";")[0] !== "application/json"
        )
          return error(415, "需要 JSON");
        const max =
          route === "sync"
            ? 16 * 1024 * 1024
            : route === "items"
              ? 2 * 1024 * 1024
              : 65536;
        if (Number(req.headers.get("Content-Length")) > max)
          return error(413, "提交数据过大");
        const reader = req.body?.getReader();
        if (!reader) return error(400, "缺少内容");
        let size = 0,
          raw = "",
          decoder = new TextDecoder();
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > max) return error(413, "提交数据过大");
          raw += decoder.decode(value, { stream: true });
        }
        try {
          body = JSON.parse(raw + decoder.decode());
        } catch {
          return error(400, "JSON 无效");
        }
        if (!body || typeof body !== "object") return error(400, "内容无效");
      }
      return this.ctx.storage.transactionSync(() =>
        this.process({ route, post, body, digest, admin }),
      );
    } catch {
      return error(500, "云端处理出错，请稍后重试");
    }
  }
  process({ route, post, body: b, digest, admin }) {
    const grants = (this.get("grants") || []).filter(
      (g) => !g.expires || g.expires > Date.now(),
    );
    const g = grants.find((x) => x.hash === digest);
    const valid =
      ID.test(b.id) &&
      HASH.test(b.hash) &&
      typeof b.name === "string" &&
      b.name.trim() &&
      b.name.length <= 60;
    const conflict = grants.some((x) => x.hash === b.hash || x.id === b.id);
    const device = {
      id: b.id,
      hash: b.hash,
      name: b.name,
      type: "device",
      created: Date.now(),
    };
    if (route === "create" && post && admin) {
      if (grants.length) return error(409, "空间已存在");
      if (!valid) return error(400, "请检查设备名称与凭据");
      this.set("grants", [device]);
      return result({ ok: true });
    }
    if (!g) return error(401, "授权已撤销");
    if (g.type === "invite") {
      if (route !== "join" || !post || !valid || conflict)
        return error(403, "配对失败");
      this.set("grants", [...grants.filter((x) => x !== g), device]);
      return result({ ok: true });
    }
    const rev = this.get("rev") || 0;
    const pending = this.get("pending") || [];
    if (route === "daily" && !post)
      return result(
        this.get("daily") || { version: 1, rules: "请提供来源、日期和简报。" },
      );
    if (g.type === "agent") {
      if (route !== "items" || !post)
        return error(403, "仅允许投递和读取每日规则");
      const checked = bundle.safeParse(b);
      if (!checked.success)
        return error(
          400,
          "内容包无效 · " + checked.error.issues[0].path.join("."),
        );
      if (pending.length >= 100) return error(429, "等待用户端同步后再提交");
      const id = crypto.randomUUID();
      this.write("in-" + id, JSON.stringify(checked.data));
      this.set("pending", [
        ...pending,
        {
          id,
          owner: "remote-" + g.id,
          time: Date.now(),
          name: g.name,
          update: g.update,
          trusted: g.trusted,
        },
      ]);
      return result({ queued: checked.data.items.length, id }, 202);
    }
    if (g.type !== "device") return error(403, "此授权无效");
    const status = () => ({
      rev,
      pending: pending.length,
      grants: grants.map(({ hash, ...rest }) => rest),
    });
    if (route === "status" && !post) return result(status());
    if (route === "grant" && post) {
      if (
        !valid ||
        !["agent", "invite"].includes(b.type) ||
        conflict ||
        grants.length >= 80
      )
        return error(400, "名称或凭据无效，或授权已满");
      this.set("grants", [
        ...grants,
        {
          ...device,
          type: b.type,
          ...(b.type === "invite"
            ? { expires: Date.now() + 600000 }
            : { trusted: b.trusted === true, update: b.update === true }),
        },
      ]);
      return result({ ok: true });
    }
    if (route === "revoke" && post) {
      if (b.id === g.id) return error(400, "请从另一台设备撤销当前设备");
      this.set(
        "grants",
        grants.filter((x) => x.id !== b.id),
      );
      const removed = pending.filter((x) => x.owner === "remote-" + b.id);
      for (const x of removed) this.write("in-" + x.id, "");
      this.set(
        "pending",
        pending.filter((x) => x.owner !== "remote-" + b.id),
      );
      return result({ ok: true });
    }
    if (route === "sync" && !post) {
      const rows = pending.slice(0, 3).map((row) => ({
        ...row,
        data: JSON.parse(this.read("in-" + row.id)),
      }));
      return result({
        ...status(),
        cipher: this.read("snapshot"),
        deliveries: rows,
      });
    }
    if (route === "sync" && post) {
      if (b.rev !== rev) return error(409, "其他设备已同步，请重试");
      if (
        typeof b.cipher !== "string" ||
        !b.cipher.startsWith("iw1.") ||
        !Array.isArray(b.ack) ||
        !b.daily ||
        JSON.stringify(b.daily).length > 40000
      )
        return error(400, "无法保存快照");
      const ack = new Set(b.ack);
      if ([...ack].some((id) => !pending.some((x) => x.id === id)))
        return error(409, "授权或供稿已变化");
      for (const row of pending)
        if (ack.has(row.id)) this.write("in-" + row.id, "");
      this.set(
        "pending",
        pending.filter((x) => !ack.has(x.id)),
      );
      this.write("snapshot", b.cipher);
      this.set("rev", rev + 1);
      this.set("daily", b.daily);
      return result({ rev: rev + 1, ok: true });
    }
    return error(404, "无此操作");
  }
}
