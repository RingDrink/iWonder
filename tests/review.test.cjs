const test = require("node:test"),
  assert = require("node:assert/strict");
const fs = require("node:fs"),
  path = require("node:path");
const { openStore, markdown } = require("../desktop/core.cjs");
const { project, reconcile, materialize } = require("../desktop/replica.cjs");
const seed = require("../desktop/seed.json");
function db(t) {
  const store = openStore(":memory:", seed);
  t.after(() => store.close());
  return store;
}
test("trusted folder Markdown stays private, including legacy entries and dependent content", (t) => {
  const store = db(t);
  const root = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "iw-md-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, "one.MD"), "# One\nPrivate note");
  store.set("trustedFolder", true);
  const svc = require("../desktop/services.cjs").services({
    store,
    folder: () => root,
    incoming: () => ["one.MD"],
    today: () => "2027-01-01",
    notify: assert.fail,
  });
  assert.equal(svc.autoFolder(), 1);
  const id = markdown("# One\nPrivate note", "one").items[0].id;
  assert.equal(store.owner(id), "private");
  const old = markdown("legacy text", "old");
  store.put(old, "folder-" + "a".repeat(32));
  const legacy = old.items[0].id;
  store.put(
    {
      version: 1,
      items: [{ ...seed.items[0], id: "dependent", refs: [legacy] }],
    },
    "local-cli",
  );
  assert(
    !store.publicRows().some((x) => [id, legacy, "dependent"].includes(x.id)),
  );
  assert(project(store.syncSnapshot()).items.some((x) => x.id === id));
});
test("sync preserves origin without transferring local privileges or refreshing unchanged expiry", (t) => {
  const a = db(t),
    b = db(t),
    owner = "local-cli";
  const x = { ...seed.items[0], id: "local-example" };
  const batch = { version: 1, items: [x] };
  a.put(batch, owner);
  const value = project(a.syncSnapshot());
  b.applySync(materialize(b.syncSnapshot(), value));
  assert.equal(project(b.syncSnapshot()).owners[x.id], owner);
  assert(!b.publicRows().some((i) => i.id === x.id));
  assert.throws(() => b.put(batch, owner), /其他来源/);
  assert.equal(a.owner(x.id), owner);
  b.save({ ...b.get("library"), prefs: { retention: 7 } });
  const now = Date.now();
  t.mock.method(Date, "now", () => now + 6 * 86400000);
  b.applySync(b.syncSnapshot());
  assert.equal(b.prune(now + 8 * 86400000), 1);
});
test("deletion propagates in either direction, simultaneous edits survive with a conflict", () => {
  const state = (notes) => ({ items: [], library: { notes } });
  const base = state([{ id: "n", text: "base" }]),
    empty = state([]),
    edited = state([{ id: "n", text: "edit" }]);
  for (const [l, r] of [
    [base, empty],
    [empty, base],
  ])
    assert.deepEqual(reconcile(base, l, r).value.library.notes, []);
  for (const [l, r] of [
    [edited, empty],
    [empty, edited],
  ]) {
    const res = reconcile(base, l, r);
    assert.equal(res.conflicts, 1);
    assert.deepEqual(res.value.library.notes, edited.library.notes);
  }
});
test("omitted permissions queue submissions without rights to replace items", async (t) => {
  const store = db(t);
  const api = require("../desktop/agent.cjs").agent(store, () => {});
  await api.start();
  t.after(() => api.stop());
  const token = api.grant("default");
  const response = await fetch(api.info().url, {
    method: "POST",
    headers: {
      authorization: "Bearer " + token,
      "content-type": "application/json",
    },
    body: JSON.stringify(require("../examples/bundle.json")),
  });
  assert.equal((await response.json()).queued, 2);
  assert.equal(store.get("queue")[0].allowUpdate, false);
});
test("RSS and collection respect Latin term boundaries", () => {
  const { matchTerms } = require("../desktop/collect.cjs");
  const concepts = [{ kind: "concept", title: "API", id: "api" }];
  assert.deepEqual(matchTerms("capital", concepts), []);
  assert.deepEqual(matchTerms("调用 API。", concepts), ["api"]);
});
test("reject non-public feed destinations and pin a verified IPv6 result", async (t) => {
  const { fetchFeed } = require("../desktop/fetch-feed.cjs");
  const {
    safeAddress,
    publicResponse,
  } = require("../desktop/public-network.cjs");
  for (const ip of [
    "::",
    "::1",
    "::ffff:192.168.1.2",
    "fe80::1",
    "fc00::1",
    "2001:db8::1",
    "2002:7f00:1::",
  ])
    assert.equal(safeAddress(ip, "example.org"), false);
  for (const host of [
    "127.0.0.1",
    "[::1]",
    "localhost",
    "device.local",
    "0x7f000001",
  ])
    await assert.rejects(fetchFeed({ url: "https://" + host }), /公开/);
  const lookup = t.mock.method(
    require("node:dns/promises"),
    "lookup",
    async () => [{ address: "192.168.0.1", family: 4 }],
  );
  await assert.rejects(fetchFeed({ url: "https://example.org/rss" }), /公开/);
  const address = "2606:4700:4700::1111";
  lookup.mock.mockImplementation(async () => [{ address, family: 6 }]);
  t.mock.method(require("node:https"), "get", (url, options, resolve) => {
    assert.equal(url.hostname, "example.org");
    assert.equal(options.family, 6);
    options.lookup(url.hostname, {}, (err, ip, family) => {
      assert.ifError(err);
      assert.equal(ip, address);
      assert.equal(family, 6);
    });
    resolve("ok");
    return { on() {} };
  });
  assert.equal(
    await publicResponse(
      new URL("https://example.org"),
      new AbortController().signal,
      "text/html",
    ),
    "ok",
  );
});
test("foreground questions preempt background concepts and resume them after completion", async (t) => {
  const store = db(t);
  store.set("active", "codex");
  store.set("autoTerms", true);
  const x = { ...seed.items[0], id: "news-test" };
  store.put({ version: 1, items: [x] }, "local-cli");
  const calls = [];
  t.mock.method(
    require("../desktop/chatgpt.cjs"),
    "chatgpt",
    ({ signal }) =>
      new Promise((resolve, reject) => {
        calls.push({ signal, resolve });
        signal.addEventListener("abort", () => reject(Error("cancelled")), {
          once: true,
        });
      }),
  );
  delete require.cache[require.resolve("../desktop/services.cjs")];
  const { services } = require("../desktop/services.cjs");
  const svc = services({
    store,
    configs: () => ({ codex: { model: "test" } }),
    refresh: assert.fail,
  });
  const bg = svc.addTerms([x.id], "local-cli");
  assert.equal(calls.length, 1);
  const question = svc.actions.run({ mode: "ask", input: "hello" });
  assert(calls[0].signal.aborted);
  await bg;
  calls[1].resolve("ok");
  assert.equal(await question, "ok");
  assert.equal(calls.length, 3);
  svc.stopTerms();
  assert(calls[2].signal.aborted);
});
test("independent Markdown imports on different days converge without conflict copies", () => {
  const state = (date) => ({
    items: markdown("# One\nShared text", "shared", date).items.map((x) => ({
      ...x,
      links: [],
    })),
    library: {},
  });
  const { value, conflicts } = reconcile(
    null,
    state("2026-12-31"),
    state("2027-01-01"),
  );
  assert.equal(conflicts, 0);
  assert.equal(value.items.length, 1);
});
test("Mac proxy mappings work for known subscriptions without trusting arbitrary addresses", async (t) => {
  const { fetchFeed } = require("../desktop/fetch-feed.cjs");
  const presets = [
    ...require("../desktop/feed-presets.json"),
    ["ArchDaily", "https://feeds.feedburner.com/Archdaily", "建筑"],
    ["Aeon", "https://aeon.co/feed.rss", "哲学"],
  ];
  const { Readable } = require("node:stream");
  const lookup = t.mock.method(
    require("node:dns/promises"),
    "lookup",
    async () => [{ address: "198.18.0.8", family: 4 }],
  );
  const request = t.mock.method(
    require("node:https"),
    "get",
    (u, options, resolve) => {
      options.lookup(u.hostname, {}, (err, ip) => {
        assert.ifError(err);
        assert.equal(ip, "198.18.0.8");
      });
      const res = Readable.from([
        Buffer.from(
          "<rss><channel><item><title>Test</title><pubDate>2026-09-09T12:00:00Z</pubDate><link>https://example.org/a</link></item></channel></rss>",
        ),
      ]);
      res.statusCode = 200;
      resolve(res);
      return { on() {} };
    },
  );
  for (const [, url, topic] of presets)
    assert.equal((await fetchFeed({ url, topic }, [])).length, 1);
  for (const url of [
    "https://feeds.feedburner.com/other",
    "https://aeon.co/feed.rss?extra=1",
    "https://www.solidot.org/other",
    "https://www.solidot.org:8443/index.rss",
    "https://example.org/custom",
  ])
    await assert.rejects(fetchFeed({ url, topic: "test" }, []));
  lookup.mock.mockImplementation(async () => [
    { address: "192.168.0.10", family: 4 },
  ]);
  await assert.rejects(fetchFeed({ url: presets[0][1], topic: "test" }, []));
  assert.equal(request.mock.callCount(), presets.length);
});
test("mapped publisher articles can use body JSON-LD without trusting other hosts", async (t) => {
  const { get, candidates } = require("../desktop/covers.cjs");
  const { Readable } = require("node:stream");
  t.mock.method(require("node:dns/promises"), "lookup", async () => [
    { address: "198.18.0.8", family: 4 },
  ]);
  t.mock.method(require("node:https"), "get", (_u, _options, resolve) => {
    const res = Readable.from([
      Buffer.from("<html><head></head>"),
      Buffer.from(
        '<body><script type="application/ld+json">{"@type":"NewsArticle","image":"/story.jpg"}</script></body>',
      ),
    ]);
    res.statusCode = 200;
    res.headers = { "content-type": "text/html" };
    resolve(res);
    return { on() {} };
  });
  const signal = new AbortController().signal;
  for (const [, feed] of require("../desktop/feed-presets.json")) {
    const url = new URL("/story?sid=839001", feed);
    const page = await get(url, "html", signal);
    assert.deepEqual(candidates(page.bytes.toString(), page.url), [
      url.origin + "/story.jpg",
    ]);
  }
  for (const host of [
    "science.nasa.gov",
    "wp.technologyreview.com",
    "news.ycombinator.com",
    "floodlightnews.org",
  ]) {
    const page = await get("https://" + host + "/post", "html", signal);
    assert.equal(new URL(page.url).hostname, host);
  }
  await assert.rejects(
    get("https://fakenasa.gov/story", "html", signal),
    /网络地址/,
  );
  await assert.rejects(
    get("https://unlisted.example.org/story", "html", signal),
    /网络地址/,
  );
  await assert.rejects(
    get("https://www.solidot.org.example.com/story", "html", signal),
    /网络地址/,
  );
});
