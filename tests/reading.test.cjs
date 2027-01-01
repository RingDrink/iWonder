const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { extract, library } = require("../desktop/reading.cjs");
test("reading keeps paragraphs, image positions and captions while dropping controls", () => {
  const { ps, imgs } = extract(
    '<header><p>skip</p></header><div class="article-content"><p><span>W</span>e read.</p><figure><img src="/pic.jpg" alt="diagram"><figcaption>A diagram</figcaption></figure><script>bad()</script><p>Second &amp; last.</p><img src="file:///bad"><img src="http://site.test/a"><aside><p>ad</p></aside><div class="no-pagemarks"><p>Share</p></div></div>',
    "https://aeon.co/essays/test",
  );
  assert.deepEqual(ps, ["We read.", "A diagram", "Second & last."]);
  assert.deepEqual(imgs, [[1, "https://aeon.co/pic.jpg", "diagram"]]);
});
test("reading identifies source previews and video descriptions", () => {
  const preview = extract(
    "<article><p>Abstract</p><h2>Access options</h2><p>pricing</p></article>",
    "https://www.nature.com/articles/a",
  );
  assert.equal(preview.restricted, true);
  assert.deepEqual(preview.ps, ["Abstract"]);
  assert.equal(
    extract(
      '<div class="article-content"><p>intro</p></div>',
      "https://aeon.co/videos/film",
    ).video,
    true,
  );
});
test("reading cache survives restart, stays local, and drops access for removed or edited entries", async (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "reading-"));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const x = { id: "feed-1", body: "teaser", url: "https://example.org/story" };
  await library(folder).save(
    x,
    { body: "Long form", translation: "正文", format: "原文" },
    [{ type: "png", after: 1, bytes: Buffer.from("sample") }],
  );
  const b = library(folder),
    [copy] = b.decorate([x]);
  assert.equal(copy.body, "Long form");
  assert.equal(x.body, "teaser");
  const arg = { key: copy.reading.key, index: 0 };
  assert.match(await b.image(arg), /^data:image\/png/);
  assert.equal(await b.image({ ...arg, index: -1 }), null);
  assert.equal(b.decorate([{ ...x, body: "edited" }])[0].reading, undefined);
  assert.equal(await b.image(arg), null);
  await assert.rejects(
    b.fetchArticle(x, () => false),
    /公开订阅/,
  );
});
