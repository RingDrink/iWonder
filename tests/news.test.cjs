const test = require("node:test"),
  assert = require("node:assert/strict");
const { linkNews } = require("../desktop/terms.cjs");
const { cards, requestTerms } = require("../desktop/glossary.cjs");
const {
  target,
  safeAddress,
  candidates,
  covers,
} = require("../desktop/covers.cjs");
const story = {
  kind: "event",
  id: "a",
  title: "芯片",
  summary: "出口管制与 AI 智能体",
  body: "AI 智能体、API、关税、算力、IPO、芯片。",
  links: [],
};
const term = (title, id = title) => ({ kind: "concept", title, id });
test("derive bounded non-destructive event links and respect word boundaries and ambiguity", () => {
  const terms = [
    term("出口管制"),
    term("AI 智能体"),
    term("智能体"),
    term("API"),
    term("芯片"),
    term("关税"),
    term("算力"),
  ];
  let [x] = linkNews([story, ...terms]);
  assert.equal(x.links.length, 4);
  assert(x.links.includes("AI 智能体"));
  assert(!x.links.includes("智能体"));
  assert.deepEqual(story.links, []);
  assert.deepEqual(
    linkNews([
      { ...story, body: "capital", links: ["manual"] },
      term("API"),
      term("出口管制", "a1"),
      term("出口管制", "a2"),
    ])[0].links,
    ["manual"],
  );
});
test("concept generation sends only headlines and summaries and drops invented or duplicate terms", () => {
  const news = [{ ...story, body: "private body", image: "private data" }];
  assert(!JSON.stringify(requestTerms(news, [])).includes("private"));
  const raw = JSON.stringify({
    terms: ["出口管制", "出口管制", "不存在", "芯片"].map((title) => ({
      title,
      summary: "摘要",
      body: "解释",
    })),
  });
  assert.deepEqual(
    cards(raw, news, [term("芯片")], "model").map((t) => t.title),
    ["出口管制"],
  );
});
test("cover metadata, forbidden addresses, cache reuse and opt out", async (t) => {
  for (const url of [
    "https://127.0.0.1",
    "http://example.com",
    "https://user@site.org",
    "https://home.local",
    "https://abc.org:8443",
  ])
    assert.throws(() => target(url));
  for (const ip of [
    "10.0.0.1",
    "127.0.0.1",
    "169.254.169.254",
    "192.168.1.1",
    "::1",
    "198.18.0.1",
  ])
    assert.equal(safeAddress(ip, "example.org"), false);
  assert.deepEqual(
    candidates(
      '<meta content="/a.jpg?a=1&amp;b=2" property="og:image"><meta name="twitter:image" content="/logo.png">',
      "https://site.org/post",
    ),
    ["https://site.org/a.jpg?a=1&b=2"],
  );
  const fs = require("node:fs"),
    dir = fs.mkdtempSync(
      require("node:path").join(require("node:os").tmpdir(), "iw-img-"),
    );
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let n = 0;
  const read = covers(dir, async () => {
    n++;
    return Buffer.from("test");
  });
  const url = "https://example.org/test";
  assert.equal(await read(url, () => false), null);
  await Promise.all([read(url, () => true), read(url, () => true)]);
  assert.match(await read(url, () => false), /^data:image/);
  assert.equal(n, 1);
});

test("match title-only concepts and aliases without changing submitted links", () => {
  const news = {
    ...story,
    title: "量化宽松政策重启，GDP 上涨",
    links: ["manual"],
  };
  const [linked] = linkNews([
    news,
    term("量化宽松"),
    { ...term("国内生产总值", "gdp"), aliases: ["GDP"] },
  ]);
  assert.deepEqual(linked.links, ["manual", "量化宽松", "gdp"]);
  assert.deepEqual(news.links, ["manual"]);
});

test("queue a burst of covers without dropping URLs or exceeding four downloads", async (t) => {
  const fs = require("node:fs");
  const dir = fs.mkdtempSync(
    require("node:path").join(require("node:os").tmpdir(), "iw-burst-"),
  );
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let active = 0,
    peak = 0,
    checked = 0;
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const read = covers(dir, async () => {
    peak = Math.max(peak, ++active);
    await gate;
    active--;
    return Buffer.from("image");
  });
  const results = await Promise.all(
    Array.from({ length: 70 }, (_, i) => {
      let first = true;
      return read("https://example.org/" + i, () => {
        if (first && ++checked === 70) release();
        first = false;
        return true;
      });
    }),
  );
  assert.equal(peak, 4);
  assert.equal(results.filter(Boolean).length, 70);
});

test("hide only duplicated trailing news credits while retaining the original submission", () => {
  const source = "联合早报",
    url = "https://example.org/news?a=1",
    date = "2026-12-03";
  const credit = `来源：${source}。原文：${url}。报道日期：${date}。`;
  const text = "据报道，听证日期定为 12 月 17 日。";
  const x = { ...story, source, url, date, body: text + " " + credit };
  const [shown] = linkNews([x, term(source)]);
  assert.equal(shown.body, text);
  assert.deepEqual(shown.links, []);
  assert.equal(x.body, text + " " + credit);
  assert.equal(linkNews([{ ...x, links: ["a", "b", "c", "d"] }])[0].body, text);
  for (const other of [
    { source: "另一来源" },
    { date: "2026-12-04" },
    { url: undefined },
    { body: credit + "\n" + text },
    { body: credit },
    { kind: "article" },
  ]) {
    const original = { ...x, ...other };
    assert.equal(linkNews([original])[0].body, original.body);
  }
});
test("prefer an established concept over a generated carrier, but keep distinct technical terms and editorial links", () => {
  const gas = term("液化天然气", "gas"),
    ship = {
      ...term("液化天然气船", "term-ship"),
      source: "AI · test",
      summary: "用于运输液化天然气的船舶",
    };
  const news = {
    ...story,
    title: "液化天然气船",
    summary: "液化天然气船航行",
    body: "出口管制与自选择偏差",
  };
  const core = term("出口管制"),
    bias = term("自选择偏差");
  const links = (x, ...cards) => linkNews([x, ...cards])[0].links;
  assert.deepEqual(links(news, ship), [ship.id]);
  assert.deepEqual(
    new Set(links(news, gas, ship, term("出口"), core, bias, term("偏差"))),
    new Set([gas.id, core.id, bias.id]),
  );
  assert.deepEqual(links(news, gas, { ...ship, source: "编辑" }), [ship.id]);
  assert(links({ ...news, links: [ship.id] }, gas, ship).includes(ship.id));
});
test("read credits with line breaks and punctuation variants", () => {
  const x = {
    ...story,
    source: "来源A",
    url: "https://example.org/a.b",
    date: "2027-01-01",
    body: "正文。\n来源: 来源A\n原文：https://example.org/a.b；报道日期: 2027-01-01",
  };
  assert.equal(linkNews([x])[0].body, "正文。");
});
