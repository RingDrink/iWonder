const { test } = require("node:test");
const assert = require("node:assert/strict");
const { openStore, markdown } = require("../desktop/core.cjs");
const { agent } = require("../desktop/agent.cjs");
const { parseFeed } = require("../desktop/feeds.cjs");
const {
  configure,
  expose,
  request,
  generated,
  prompt,
} = require("../desktop/provider.cjs");
const seed = require("../desktop/seed.json");
const sample = require("../examples/bundle.json");
const fixture = () => openStore(":memory:", seed);
test("validate seed, reject partial batches, require stable type and existing concept references", () => {
  const db = fixture();
  const before = db.snapshot();
  for (const update of [
    { id: "m87", kind: "concept" },
    { links: ["unknown"] },
    { date: "2025-02-29" },
    { url: "javascript:alert(1)" },
    { id: "../path" },
    { kind: "bad" },
    { title: "" },
    { id: "", body: 1 },
  ]) {
    const bad = structuredClone(sample);
    Object.assign(bad.items[0], update);
    assert.throws(() => db.put(bad));
    assert.deepEqual(db.snapshot(), before);
  }
  const repeated = structuredClone(sample);
  repeated.items.push(repeated.items[0]);
  assert.throws(() => db.put(repeated));
  assert.equal(db.put(sample).added, 2);
  assert.equal(db.put(sample).skipped, 2);
  const edit = structuredClone(sample);
  edit.items[0].title = "新版";
  assert.equal(db.put(edit).updates, 1);
  assert.equal(db.rows()[0].title, "新版");
  db.close();
});
test("backups preserve personal data and cannot replace secrets or grant tokens", () => {
  const db = fixture();
  db.set("models", { private: "opaque" });
  db.set("grants", [{ id: "granted" }]);
  db.save({
    ...db.snapshot().library,
    notes: [{ id: "n", ref: "bell", text: "private note", time: 12 }],
  });
  const a = { format: "iwonder-1", ...db.snapshot() };
  assert(!JSON.stringify(a).includes("opaque"));
  assert.throws(() => db.restore({ ...a, grants: [] }));
  assert.throws(() =>
    db.restore({ ...a, library: { ...a.library, saved: ["ghost"] } }),
  );
  assert.deepEqual(db.get("grants"), [{ id: "granted" }]);
  db.put(sample);
  db.restore(a);
  assert.deepEqual(db.get("grants"), []);
  assert.equal(db.get("models").private, "opaque");
  assert.deepEqual(db.snapshot().library, a.library);
  db.close();
});
test("Markdown as text, Unicode, partial invalid input", () => {
  const db = fixture();
  const data = markdown("# 旅途\r\n\r\n旅途的意义。\n## 二\n原文", "note.md");
  db.put(data);
  assert.equal(db.rows()[0].title, "旅途");
  assert.equal(
    db.put(
      markdown(
        "# 旅途\r\n\r\n旅途的意义。\n## 二\n原文",
        "note.md",
        "2025-10-01",
      ),
    ).skipped,
    1,
  );
  assert.throws(() => db.put(markdown("", "empty")));
  db.close();
});
test("agent scopes, authenticated reads, origin filter, ownership and revocation", async (t) => {
  const db = fixture();
  let count = 0;
  const api = agent(db, () => count++);
  await api.start();
  t.after(() => {
    api.stop();
    db.close();
  });
  const write = api.grant("writer", false, true, true);
  const read = api.grant("editor", true, true, true);
  const send = (key, data, headers = {}) =>
    fetch(api.info().url, {
      method: data ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + key,
        "content-type": "application/json",
        ...headers,
      },
      body: data && JSON.stringify(data),
    });
  assert.equal((await send("unknown")).status, 401);
  assert.equal((await send(write)).status, 403);
  assert.equal(
    (await send(read, null, { origin: "https://example.com" })).status,
    403,
  );
  assert.equal((await send(write, sample)).status, 200);
  assert.equal((await send(write, sample)).status, 200);
  assert.equal(count, 1);
  const changed = structuredClone(sample);
  changed.items[0].title = "再次更新";
  assert.equal((await send(read, changed)).status, 400);
  assert.equal((await send(write, changed)).status, 200);
  assert.equal(count, 2);
  const body = await (await send(read)).json();
  assert.deepEqual(Object.keys(body), ["version", "items"]);
  assert.equal(body.items[0].title, "再次更新");
  assert(!JSON.stringify(db.get("grants")).includes(write));
  api.revoke(api.info().grants[0].id);
  assert.equal((await send(write, sample)).status, 401);
});
test("RSS and Atom import dates, links, deduplication and entity limits", () => {
  const rss =
    "<item><title>消息 &amp; 更多</title><pubDate>2026-09-09T12:00:00Z</pubDate><link>https://example.com/1</link><description><![CDATA[<p>引力</p>]]></description></item>";
  const items = parseFeed(
    "<rss><channel><title>来源</title>" + rss + rss + "</channel></rss>",
    "https://example.com/feed",
    "物理学",
    seed.items,
  );
  assert.equal(items.length, 1);
  assert.equal(items[0].title, "消息 & 更多");
  assert.deepEqual(items[0].links, ["gravity"]);
  const atom =
    '<feed><title>频道</title><entry><title>标题</title><updated>2026-09-09T12:00:00Z</updated><link href="/two"/><summary>段落</summary></entry></feed>';
  const [entry] = parseFeed(atom, "https://example.com/feed", "");
  assert.equal(entry.url, "https://example.com/two");
  assert.throws(() => parseFeed("<!DOCTYPE rss><rss/>", "", ""));
  assert.throws(() =>
    parseFeed(
      atom.replace("/two", "javascript:1"),
      "https://example.com/feed",
      "",
    ),
  );
});
test("provider boundaries and generation reuse existing concepts", async () => {
  const vault = {
    isEncryptionAvailable: () => true,
    encryptString: (s) => Buffer.from(s),
    decryptString: (b) => b.toString(),
  };
  const prev = configure(
    {
      id: "custom",
      base: "https://example.com/v1",
      model: "model",
      key: "not-a-real-key",
    },
    null,
    vault,
  );
  assert(!JSON.stringify(expose({ custom: prev })).includes(prev.secret));
  assert.throws(() =>
    configure(
      { id: "custom", base: "https://another.example/v1", model: "model" },
      prev,
      vault,
    ),
  );
  assert.throws(() =>
    configure(
      { id: "custom", base: "http://example.com/v1", model: "model", key: "x" },
      null,
      vault,
    ),
  );
  assert.throws(() =>
    configure({ id: "openai", model: "model", key: "x" }, null, {
      isEncryptionAvailable: () => false,
    }),
  );
  const q = prompt({
    mode: "ask",
    input: "为什么",
    context: "阅读上下文",
    quote: "短句",
  });
  assert(q[1].content.includes("短句"));
  assert.throws(() => generated("broken", "test", seed.items, "2026-01-01"));
  const out = generated(
    JSON.stringify({
      title: "光",
      body: "引力",
      summary: "引力",
      concepts: [{ title: "引力" }],
    }),
    "test",
    seed.items,
    "2026-01-01",
  );
  assert.equal(out.items.length, 1);
  assert.deepEqual(out.items[0].links, ["gravity"]);
  const db = fixture();
  db.put(out);
  db.close();
});
test("three provider presets send separate compatible requests, report status without body or secrets", async (t) => {
  const vault = {
    isEncryptionAvailable: () => true,
    encryptString: (s) => Buffer.from(s),
    decryptString: (b) => b.toString(),
  };
  const seen = [];
  t.mock.method(global, "fetch", async (url, opts) => {
    seen.push(url);
    assert.equal(opts.redirect, "error");
    assert.equal(opts.headers.Authorization, "Bearer test");
    assert(JSON.parse(opts.body).model);
    return Response.json({ choices: [{ message: { content: "回答" } }] });
  });
  for (const p of expose({}).slice(0, 3)) {
    const c = configure({ ...p, key: "test" }, null, vault);
    assert.equal(
      await request(c, vault, [], new AbortController().signal),
      "回答",
    );
  }
  assert.deepEqual(
    seen.map((u) => new URL(u).hostname),
    ["api.openai.com", "api.grok.com", "api.deepseek.com"],
  );
  global.fetch.mock.mockImplementation(
    async () => new Response("do not log", { status: 429 }),
  );
  await assert.rejects(
    request(
      { base: "https://example.com" },
      vault,
      [],
      new AbortController().signal,
    ),
    (e) => e.message.includes("429") && !e.message.includes("log"),
  );
});
