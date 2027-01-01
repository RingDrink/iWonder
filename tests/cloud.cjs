const { makeSync, request } = require("../desktop/replica.cjs");
const { initial } = require("../desktop/core.cjs");
const assert = require("node:assert/strict");
const seed = require("../desktop/seed.json").items;
function device() {
  let config = null,
    base = null;
  let s = {
    items: structuredClone(seed),
    library: structuredClone(initial),
    owners: Object.fromEntries(seed.map((x) => [x.id, "seed"])),
    queue: [],
  };
  const adapter = {
    config: () => config,
    setConfig: (v) => (config = v),
    base: () => base,
    setBase: (v) => (base = v),
    snapshot: () => structuredClone(s),
    apply: (v) => (s = v),
  };
  return {
    cloud: makeSync(adapter),
    get s() {
      return s;
    },
    get c() {
      return config;
    },
  };
}
async function main() {
  const a = device(),
    b = device(),
    foreign = device(),
    host = "http://127.0.0.1:8947";
  const code = require("fs")
    .readFileSync("cloud/.dev.vars", "utf8")
    .split("REGISTER_TOKEN=")[1]
    .trim();
  await a.cloud.provision({ name: "PC", host, code });
  a.s.library.prefs = { daily: "保留来源和重点概念", retention: 30 };
  a.s.library.notes = [{ id: "note", text: "secret sample content", time: 1 }];
  a.s.items.push({ ...seed[1], id: "v1", title: "vault sample" });
  a.s.owners.v1 = "vault";
  await a.cloud.sync();
  const invite = await a.cloud.grant({ name: "mac", type: "invite" });
  await b.cloud.provision({ name: "Mac", invite });
  await assert.rejects(foreign.cloud.provision({ name: "bad", invite }));
  await b.cloud.sync();
  assert.equal(b.s.library.prefs.daily, "保留来源和重点概念");
  assert.equal(b.s.library.prefs.retention, undefined);
  assert(!b.s.items.some((x) => x.id === "v1"));
  assert.equal(b.s.library.notes[0].text, "secret sample content");
  const raw = await request(b.c, "sync");
  assert(!JSON.stringify(raw).includes("secret sample content"));
  a.s.library.notes[0].text = "PC edit";
  b.s.library.notes[0].text = "Mac edit";
  b.s.library.saved.push("m87");
  await Promise.all([a.cloud.sync(), b.cloud.sync()]);
  await a.cloud.sync();
  await b.cloud.sync();
  assert.deepEqual(
    new Set(a.s.library.notes.map((n) => n.text)),
    new Set(["PC edit", "Mac edit"]),
  );
  assert.deepEqual(a.s.library.saved, ["m87"]);
  assert(a.s.items.some((x) => x.id === "v1"));
  b.s.library.saved = [];
  await b.cloud.sync();
  await a.cloud.sync();
  assert.equal(a.s.library.saved.length, 0);
  const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
  const {
    StreamableHTTPClientTransport,
  } = require("@modelcontextprotocol/sdk/client/streamableHttp.js");
  const removed = a.s.library.notes[0].id;
  a.s.library.notes = a.s.library.notes.filter((n) => n.id !== removed);
  const syncing = a.cloud.sync();
  assert(a.cloud.isSyncing());
  await syncing;
  assert(!a.cloud.isSyncing());
  await b.cloud.sync();
  assert(!b.s.library.notes.some((n) => n.id === removed));
  const mcp = await a.cloud.grant({
    name: "test-mcp",
    type: "agent",
    trusted: false,
    update: false,
  });
  const client = new Client({ name: "iwonder-test", version: "1.0" });
  const transport = new StreamableHTTPClientTransport(
    new URL(mcp.url.replace(/items$/, "mcp")),
    { requestInit: { headers: { Authorization: "Bearer " + mcp.token } } },
  );
  await client.connect(transport);
  const tools = await client.listTools();
  assert.deepEqual(
    tools.tools.map((t) => t.name),
    ["iwonder_daily", "iwonder_publish"],
  );
  const rules = await client.callTool({ name: "iwonder_daily", arguments: {} });
  assert.match(rules.content[0].text, /保留来源和重点概念/);
  const out = await client.callTool({
    name: "iwonder_publish",
    arguments: { version: 1, items: [{ ...seed[0], id: "test-mcp-data" }] },
  });
  assert.equal(JSON.parse(out.content[0].text).queued, 1);
  await client.close();
  await b.cloud.sync();
  assert.equal(b.s.queue.length, 1);
  assert(!b.s.items.some((t) => t.id === "test-mcp-data"));
  console.log(
    "PASS remote MCP negotiation, discovery, preference read and nontrusted upload to review queue",
  );
  const { url, token } = await a.cloud.grant({
    name: "daily",
    type: "agent",
    trusted: true,
    update: true,
  });
  const sample = structuredClone(require("../examples/bundle.json"));
  const post = async (v) =>
    fetch(url, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(v),
    });
  const preferences = await request(a.c, "daily", undefined, token);
  assert.match(preferences.rules, /来源/);
  await assert.rejects(request(a.c, "sync", undefined, token));
  assert.equal((await post(sample)).status, 202);
  await a.cloud.sync();
  await b.cloud.sync();
  assert(b.s.items.some((x) => x.id === "urban-heat"));
  assert.equal(b.s.items[0].id, sample.items[0].id);
  const settled = await b.cloud.sync();
  assert.equal(settled.changed, false);
  const repeat = await a.cloud.sync();
  assert.equal(repeat.changed, false);
  assert.equal(repeat.rev, settled.rev);
  sample.items[0].title = "远端增量";
  assert.equal((await post(sample)).status, 202);
  await b.cloud.sync();
  await a.cloud.sync();
  assert(a.s.items.some((x) => x.title === "远端增量"));
  const revoked = a.cloud.info().grants.find((g) => g.name === "daily");
  await a.cloud.revoke(revoked.id);
  assert.equal((await post(sample)).status, 401);
  const network = globalThis.fetch;
  try {
    globalThis.fetch = async () => {
      throw new Error("offline");
    };
    await assert.rejects(b.cloud.sync(), /无法连接同步服务/);
    assert.equal(b.cloud.info().needsPairing, false);
    assert.equal(b.cloud.info().auto, true);
  } finally {
    globalThis.fetch = network;
  }
  await b.cloud.sync();
  await a.cloud.revoke(b.c.id);
  const revokedCopy = structuredClone(b.s);
  await assert.rejects(b.cloud.sync(), (e) => e.status === 401);
  assert.equal(b.cloud.info().needsPairing, true);
  assert.equal(b.cloud.info().auto, false);
  assert.equal(b.cloud.info().grants.length, 0);
  assert.deepEqual(b.s, revokedCopy);
  b.cloud.disconnect();
  assert.equal(b.cloud.info(), null);
  assert.deepEqual(b.s, revokedCopy);
  const before = (await a.cloud.sync()).rev;
  assert.equal(before, (await a.cloud.sync()).rev);
  console.log(
    "PASS local Worker, encrypted two-device sync, concurrent edits, deletion, private Vault, trusted daily delivery, update, single-use pairing, agent/device revocation",
  );
}
main().catch((e) => {
  console.error(e.message, e.stack?.split("\n").slice(-4));
  process.exitCode = 1;
});
