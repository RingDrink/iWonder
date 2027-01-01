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
