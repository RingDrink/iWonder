const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const {
  StdioClientTransport,
} = require("@modelcontextprotocol/sdk/client/stdio.js");
const { openStore } = require("../desktop/core.cjs");
const { agent } = require("../desktop/agent.cjs");
const sample = require("../examples/bundle.json");
test("MCP stdio initialization, publication, lookup and revocation", async (t) => {
  const db = openStore(":memory:", require("../desktop/seed.json"));
  const api = agent(db, () => {});
  await api.start();
  const token = api.grant("fixture", true, true, true);
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [process.env.IW_MCP_PATH || require.resolve("../scripts/mcp.cjs")],
    env: { IWONDER_TOKEN: token, IWONDER_PORT: new URL(api.info().url).port },
  });
  const client = new Client({ name: "iwonder-tests", version: "1.0.0" });
  t.after(async () => {
    await client.close();
    api.stop();
    db.close();
  });
  await client.connect(transport);
  const tools = await client.listTools();
  assert.equal(tools.tools.length, 4);
  const call = async (name, args) =>
    client.callTool({ name: "iwonder_" + name, arguments: args });
  assert.match(
    JSON.parse((await call("daily", {})).content[0].text).rules,
    /来源/,
  );
  const result = await call("publish", sample);
  assert.equal(JSON.parse(result.content[0].text).added, 2);
  assert.equal(
    JSON.parse((await call("search", { query: "热岛" })).content[0].text)
      .length,
    2,
  );
  const read = await call("get", { id: "urban-heat" });
  assert.equal(JSON.parse(read.content[0].text).title, "城市热岛");
  api.revoke(api.info().grants[0].id);
  assert.equal((await call("get", { id: "bell" })).isError, true);
});

test("CLI discovers the delivery contract, validates, queues once and respects revocation", async (t) => {
  const db = openStore(":memory:", require("../desktop/seed.json"));
  const api = agent(db, () => {});
  t.after(() => {
    api.stop();
    db.close();
  });
  await api.start();
  const token = api.grant("test contributor", false, false, false);
  const run = (args, data) =>
    new Promise((resolve, reject) => {
      const proc = require("node:child_process").spawn(
        process.execPath,
        [
          process.env.IW_CLI_PATH || require.resolve("../scripts/client.cjs"),
          ...args,
        ],
        {
          env: {
            ...process.env,
            IWONDER_URL: api.info().url,
            IWONDER_TOKEN: token,
          },
        },
      );
      let out = "",
        err = "";
      proc.on("error", reject);
      proc.stdout.on("data", (b) => (out += b));
      proc.stderr.on("data", (b) => (err += b));
      proc.on("close", (code) => (code ? reject(Error(err)) : resolve(out)));
      proc.stdin.end(JSON.stringify(data));
    });
  const contract = JSON.parse(await run([]));
  assert(contract.instructions.some((x) => x.includes("publish")));
  assert(!JSON.stringify(contract).includes(token));
  assert.deepEqual(JSON.parse(await run(["validate"], contract.example)), {
    items: 1,
  });
  await assert.rejects(
    run(["publish"], { version: 1, items: [{}] }),
    /格式错误/,
  );
  assert.equal(db.get("queue")?.length || 0, 0);
  const publish = async () => JSON.parse(await run(["publish"], sample));
  assert.deepEqual(await publish(), { queued: 2, duplicate: false });
  assert.deepEqual(await publish(), { queued: 2, duplicate: true });
  assert.equal(db.get("queue").length, 1);
  assert.equal(db.get("queue")[0].allowUpdate, false);
  await assert.rejects(run(["search", "热岛"]), /未授权/);
  api.revoke(api.info().grants[0].id);
  await assert.rejects(publish(), /授权无效/);
});

test(
  "Mac command rotates session credentials and preserves unrelated executables",
  { skip: process.platform !== "darwin" },
  async (t) => {
    const fs = require("node:fs"),
      path = require("node:path");
    const dir = fs.mkdtempSync(
      path.join(require("node:os").tmpdir(), "iw-publisher-"),
    );
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const cli = require("../desktop/local-cli.cjs").localCli(
      dir,
      dir,
      require.resolve("../scripts/client.cjs"),
    );
    const file = path.join(dir, "cli-session.json"),
      bin = path.join(dir, ".local/bin/iwonder");
    const first = cli.start(47831);
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    assert(!fs.readFileSync(bin, "utf8").includes(first));
    assert.notEqual(cli.start(47831), first);
    cli.stop(true);
    assert(!fs.existsSync(file));
    assert(!fs.existsSync(bin));
    fs.writeFileSync(bin, "unrelated");
    assert.throws(() => cli.start(47831), /未覆盖/);
    assert.equal(fs.readFileSync(bin, "utf8"), "unrelated");
  },
);

test("Mac auto-collection is opt-in, insert-only and reset by revocation", async (t) => {
  const db = openStore(":memory:", require("../desktop/seed.json"));
  const api = agent(db, () => {});
  t.after(() => {
    api.stop();
    db.close();
  });
  await api.start();
  api.localPublisher("fixture");
  const send = (data) =>
    fetch(api.info().url, {
      method: data ? "POST" : "GET",
      headers: {
        Authorization: "Bearer fixture",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(data),
    });
  const pending = structuredClone(sample);
  pending.items[0].title += " 待审";
  assert.equal((await (await send(pending)).json()).queued, 2);
  api.setLocalAutoCollect(true);
  api.localPublisher("fixture");
  assert.equal((await (await send(sample)).json()).added, 2);
  assert.equal(db.get("queue").length, 1);
  assert.equal((await send()).status, 403);
  assert.match((await (await send(pending)).json()).error, /只能新增/);
  api.setLocalAutoCollect(false);
  assert.equal((await (await send(sample)).json()).queued, 2);
  api.setLocalAutoCollect(true);
  api.localPublisher(null);
  assert.equal((await send(sample)).status, 401);
  assert.throws(() => api.setLocalAutoCollect(true), /先启用/);
  api.localPublisher("fixture");
  assert.equal(api.info().grants[0].trusted, false);
});

test("news covers accept bounded inline JPEG data and reject external resources", async () => {
  const { bundle, validate } = require("../desktop/schema.cjs");
  const jpeg = await require("sharp")("public/news-0.webp").jpeg().toBuffer();
  const data = structuredClone(sample);
  const item = data.items[0];
  item.imageCredit = "新闻来源";
  item.image = "data:image/jpeg;base64," + jpeg.toString("base64");
  assert.equal(validate(bundle, data).items[0].image, item.image);
  for (const src of [
    "file:///private",
    "https://example.org/a.jpg",
    "data:image/svg+xml;base64,AAAA",
    item.image + "A".repeat(160000),
  ]) {
    item.image = src;
    assert.throws(() => validate(bundle, data), /格式错误/);
  }
});
