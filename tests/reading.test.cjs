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
  const player =
    '<article><audio controls src="/sound.mp3"></audio><p>Story about the sky.</p></article>';
  const page = (kind) =>
    extract(
      '<script type="application/ld+json">{"@type":"' +
        kind +
        '"}</script>' +
        player,
      "https://paper.example/sky",
    );
  assert.equal(page("PodcastEpisode").video, true);
  assert.equal(page("Article").video, false);
  assert.equal(
    extract(player, "https://open.spotify.com/episode/123").video,
    true,
  );
  assert.equal(
    extract(player, "https://www.ximalaya.com/sound/789").video,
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

const { parseFeed } = require("../desktop/feeds.cjs");
const { candidates, present } = require("../desktop/digest.cjs");
const { programme, recommendable } = require("../desktop/editorial.cjs");
const item = (name, fields = "") =>
  "<item><title>" +
  name +
  "</title><link>https://paper.example/" +
  name +
  "</link><pubDate>2026-09-09</pubDate>" +
  fields +
  "</item>";
test("RSS skips episodes and player pages but keeps illustrated reporting about podcasts", () => {
  const feed = (items) =>
    parseFeed(
      "<rss><channel><title>Weekly</title>" + items + "</channel></rss>",
      "https://paper.example/feed",
      "阅读",
    );
  const audio = item(
    "audio",
    '<enclosure type="audio/mpeg" url="https://pod.example/file"/>',
  );
  const rows = feed(
    audio +
      item("other", "<itunes:duration>13:51</itunes:duration>") +
      item(
        "media",
        '<media:group><media:content medium="video" url="https://film.example/show"/></media:group>',
      ) +
      item("sounds/play/42") +
      item("videos/report") +
      item("series.mp3") +
      item(
        "The-podcast-industry",
        '<media:content medium="image" url="https://paper.example/photo.png"/><description><![CDATA[<p>News about podcasts.</p><script>tracking()</script><p>How the industry is changing.</p>]]></description>',
      ),
  );
  assert.equal(rows.length, 1);
  assert.equal(
    rows[0].body,
    "News about podcasts.\n\nHow the industry is changing.",
  );
  assert.throws(() => feed(audio), /音视频/);
});
test("Atom enclosure links do not replace the article and XHTML paragraph boundaries survive", () => {
  const entry = (url, extra) =>
    '<entry><title>Story</title><link rel="alternate" href="' +
    url +
    '"/><updated>2026-09-09</updated>' +
    extra +
    "</entry>";
  const articles = parseFeed(
    "<feed>" +
      entry("/episode", '<link rel="enclosure" href="/episode.m4a?x=1"/>') +
      entry(
        "/story",
        '<link rel="enclosure" type="image/png" href="/pic"/><content type="xhtml"><div><p>One <b>two</b>.</p><p>Three.</p></div></content>',
      ) +
      "</feed>",
    "https://paper.example/feed",
    "",
  );
  assert.equal(articles.length, 1);
  assert.equal(articles[0].url, "https://paper.example/story");
  assert.equal(articles[0].body, "One two.\n\nThree.");
});
test("RSS ignores illegal XML control characters in prose without relaxing structural checks", () => {
  const feed = (xml) => parseFeed(xml, "https://paper.example/rss", "科学");
  const xml =
    "<rss><channel>" +
    item(
      "first",
      "<description><![CDATA[Word.\x08 Sound?\n\nNext \x08line 🌤]]></description>",
    ) +
    item("second", "<description>More\twords</description>") +
    "</channel></rss>";
  assert.deepEqual(
    feed(xml).map((x) => x.body),
    ["Word. Sound?\n\nNext line 🌤", "More words"],
  );
  assert.throws(() => feed("<!DOCTYPE rss>" + xml), /DTD/);
  assert.throws(() => feed(xml.replace("</channel>", "</other>")));
});
test("old programme descriptions and restricted previews stay out of discovery and digest even when pinned", () => {
  const row = {
    id: "feed-ok",
    topics: ["Science"],
    links: [],
    title: "Research",
    body: "A scientist discusses the rise of podcasts.",
    source: "Example",
    url: "https://paper.example/story",
  };
  const rejected = [
    { body: "Download the Nature Podcast 20 July" },
    { body: "The new season\n\nAbout the Game Developer Podcast\n\nCredits." },
    { reading: { format: "仅摘要" } },
    { reading: { format: "视频介绍" } },
    { reading: { format: "音频介绍" } },
    { body: "https://paper.example/something" },
    { title: "We’re hiring an editor" },
  ].map((v, i) => ({ ...row, id: "feed-" + i, url: row.url + i, ...v }));
  const items = [...rejected, row];
  assert.deepEqual(candidates({ items, library: { hidden: [], muted: [] } }), [
    row,
  ]);
  assert.deepEqual(
    present(items, { time: Date.now(), items: rejected }).ordered,
    [row],
  );
  assert.equal(recommendable({ ...rejected[2], id: "saved-article" }), true);
  assert.equal(
    programme({ ...row, body: "Podcasting is a subject of study." }),
    false,
  );
});
test("article extraction retains section structure, equations and numbered figure references", () => {
  const { ps, imgs, roles } = extract(
    '<article><h2>States of water</h2><p>See <a href="#fig-water">[link]</a> for H<sub>2</sub>O.</p>' +
      '<div id="fig-water"><div class="figcaption">Ice and water.</div><p><img src="/ice.jpg" alt="Ice"></p></div>' +
      '<figure><figcaption>Salt</figcaption><img src="/tiny" srcset="/small 150w, /chart.png 1152w"></figure>' +
      '<img alt="QR Code" src="/scan.png"><p>$$x + y$$</p><div data-block="media"><p>To play this video</p></div>' +
      "<ul><li><p>A list item</p></li></ul><blockquote><p>Quotation.</p></blockquote></article>",
    "https://paper.example/science",
  );
  assert.deepEqual(ps, [
    "States of water",
    "See Figure 1 for H₂O.",
    "Figure 1. Ice and water.",
    "Salt",
    "x + y",
    "A list item",
    "Quotation.",
  ]);
  assert.deepEqual(imgs, [
    [2, "https://paper.example/ice.jpg", "Ice"],
    [3, "https://paper.example/chart.png", ""],
  ]);
  assert.deepEqual(roles, {
    0: "heading",
    2: "caption",
    3: "caption",
    4: "equation",
    5: "list",
    6: "quote",
  });
});
test("an abstract is a preview unless a public main text follows it", () => {
  const run = (extra) =>
    extract(
      '<div class="c-article-body"><h2>Abstract</h2><p>Short overview</p>' +
        extra +
        "</div>",
      "https://www.nature.com/articles/example",
    );
  assert.equal(run("").incomplete, true);
  const study = run(
    '<section class="app-explore-related-subjects"><h2>Explore related subjects</h2></section><div class="main-content"><h2>Main</h2><p>The study.</p></div>',
  );
  assert.equal(study.incomplete, false);
  assert.deepEqual(study.ps, [
    "Abstract",
    "Short overview",
    "Main",
    "The study.",
  ]);
  assert.equal(
    run('<div class="app-access-wall"><p>Login</p></div>').incomplete,
    true,
  );
  assert.equal(run('<div id="content-placeholder"></div>').incomplete, true);
});
function scratchLibrary(t, options) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "iw-story-"));
  t.after(() => fs.rmSync(dir, { force: true, recursive: true }));
  return library(dir, options);
}
const story = {
  id: "feed-story",
  title: "Report",
  url: "https://paper.example/story",
  body: "One line",
};
test("a loader is not a paywall, but an explicitly partial ArchDaily article keeps its public lead and photos as a preview", async (t) => {
  const lead = "Public introduction to the projects. ".repeat(14).trim();
  const markup =
    '<article class="afd-post-content"><p>' +
    lead +
    '</p><img src="/hero.jpg"><div id="content-placeholder"><img src="/loader.gif"></div></article>' +
    "<h2>Image gallery</h2>";
  const url = "https://www.archdaily.com/example";
  const plain = extract(markup, url);
  assert(!plain.incomplete);
  assert.equal(plain.imgs.length, 1);
  const schema =
    '<script type="application/ld+json">' +
    JSON.stringify({
      isAccessibleForFree: true,
      hasPart: [
        {
          isAccessibleForFree: false,
          cssSelector: ".gated-content",
        },
      ],
    }) +
    "</script>";
  const x = { ...story, url };
  const local = scratchLibrary(t, {
    get: async (url, kind) => ({
      url,
      bytes:
        kind === "article"
          ? Buffer.from(schema + markup)
          : Buffer.from([255, 216, 255, 1]),
    }),
  });
  await local.fetchArticle(x, () => true);
  const [row] = local.decorate([x]);
  assert.equal(row.body, lead);
  assert.equal(row.reading.format, "仅摘要");
  assert.equal(row.reading.figures.length, 1);
  assert.equal(local.recommend(x), false);
});
test("public article is readable before delayed images, preserves original order and coalesces duplicate opens", async (t) => {
  let release;
  const slow = new Promise((resolve) => {
    release = resolve;
  });
  let textReady;
  const ready = new Promise((resolve) => {
    textReady = resolve;
  });
  let requests = 0;
  const html =
    '<article><h2>Story</h2><img src="/slow"><p>' +
    "The body of the story. ".repeat(30) +
    '</p><img src="/fast"><img src="/bad"></article>';
  const local = scratchLibrary(t, {
    get: async (url, kind) => {
      if (kind === "article") {
        requests++;
        return { bytes: Buffer.from(html), url };
      }
      if (url.endsWith("slow")) await slow;
      if (url.endsWith("bad")) throw Error("Offline");
      return {
        bytes: Buffer.from([255, 216, 255, url.endsWith("slow") ? 1 : 2]),
      };
    },
  });
  const a = local.fetchArticle(story, () => true, textReady),
    b = local.fetchArticle(story, () => true);
  await ready;
  const [text] = local.decorate([story]);
  assert.equal(text.reading.roles[0], "heading");
  assert(text.body.length > 270);
  assert.deepEqual(text.reading.figures, []);
  release();
  await Promise.all([a, b]);
  assert.equal(requests, 1);
  const [full] = local.decorate([story]);
  assert.deepEqual(
    full.reading.figures.map((f) => f.after),
    [1, 2],
  );
  assert.equal(story.body, "One line");
});
test("programme pages, access walls and revoked sources never yield fake articles or load their images", async (t) => {
  for (const [tag, format] of [
    ["<p>In this episode we discuss the skies</p>", "节目介绍"],
    ["<h2>Access options</h2>", "仅摘要"],
  ]) {
    let requests = 0;
    const local = scratchLibrary(t, {
      get: async (url) => {
        requests++;
        return {
          url,
          bytes: Buffer.from(
            "<article>" + tag + '<img src="/photo"></article>',
          ),
        };
      },
    });
    await local.fetchArticle(story, () => true);
    assert.equal(local.recommend(story), false);
    const [row] = local.decorate([story]);
    assert.equal(row.reading.format, format);
    assert.equal(row.body, story.body);
    assert.equal(requests, 1);
  }
  let permitted = true;
  const local = scratchLibrary(t, {
    get: async (url) => {
      permitted = false;
      return {
        url,
        bytes: Buffer.from(
          "<article><p>" + "Test. ".repeat(100) + "</p></article>",
        ),
      };
    },
  });
  await assert.rejects(
    local.fetchArticle(story, () => permitted),
    /订阅已变更/,
  );
  assert.equal(local.decorate([story])[0].reading, undefined);
});
test("retry after restart fills only missing figures without changing the text or its captions", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "iw-offline-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const hits = [];
  let online = false;
  async function get(url, kind) {
    hits.push(new URL(url).pathname);
    if (kind === "article")
      return {
        url,
        bytes: Buffer.from(
          "<article><p>" +
            "Text. ".repeat(65) +
            '</p><figure><img src="/first?key=private" alt="Earlier"><figcaption>Caption</figcaption></figure>' +
            '<img src="/second" alt="Later"></article>',
        ),
      };
    const first = url.includes("first");
    if (first && !online) throw Error("connection lost");
    return { bytes: Buffer.from([255, 216, 255, first ? 1 : 2]) };
  }
  const first = library(dir, { get });
  await first.fetchArticle(story, () => true);
  const [before] = first.decorate([story]);
  assert.deepEqual(before.reading.gaps, [
    { after: 1, slot: 0, alt: "Earlier" },
  ]);
  assert(!JSON.stringify(before).includes("key=private"));
  assert.equal(before.reading.figures[0].alt, "Later");
  online = true;
  const restart = library(dir, { get });
  await assert.rejects(
    restart.fetchArticle(story, () => false),
    /公开订阅/,
  );
  await restart.fetchArticle(story, () => true);
  await restart.fetchArticle(story, () => true);
  assert.deepEqual(hits, ["/story", "/first", "/second", "/first"]);
  const [after] = library(dir).decorate([story]);
  assert.equal(after.body, before.body);
  assert.deepEqual(after.reading.roles, before.reading.roles);
  assert.equal(after.reading.gaps, undefined);
  assert.deepEqual(
    after.reading.figures.map((x) => x.alt),
    ["Earlier", "Later"],
  );
  assert.equal(after.reading.figures[1].hash, before.reading.figures[0].hash);
  assert(
    !fs
      .readFileSync(path.join(dir, after.reading.key + ".json"), "utf8")
      .includes("key=private"),
  );
});
test("Chinese publishers support loose paragraphs, linked text and lazy images without related links", () => {
  const { ps } = extract(
    '<div class="p_mainnew">前半段<a href="/source">原始报道</a>后半段。<br><br>下一段。<p>最后。</p></div>',
    "https://www.solidot.org/story",
  );
  assert.deepEqual(ps, ["前半段原始报道后半段。", "下一段。", "最后。"]);
  const report = extract(
    '<div id="paragraph" class="post_content"><p>新闻。</p><p><img src="/blank" data-original="//img.ithome.com/photo.jpg"></p><p>相关阅读：</p><ul><li>另一篇</li></ul></div>',
    "https://www.ithome.com/one.htm",
  );
  assert.deepEqual(report.ps, ["新闻。"]);
  assert.deepEqual(report.imgs, [[1, "https://img.ithome.com/photo.jpg", ""]]);
});
test("HTML tags and menu lines do not outweigh an article, but a longer original story is protected", async (t) => {
  const text = "The rings of Saturn surround the planet. ".repeat(12).trim();
  const local = scratchLibrary(t, {
    get: async (url) => ({
      url,
      bytes: Buffer.from("<article><p>" + text + "</p></article>"),
    }),
  });
  const noisy = {
    ...story,
    body:
      "Archive\nSearch\nCalendar\n".repeat(98) +
      '<img src="/image" srcset="' +
      "thumbnail ".repeat(600) +
      '">\n' +
      text,
  };
  await local.fetchArticle(noisy, () => true);
  assert.equal(local.decorate([noisy])[0].body, text);
  const longer = { ...story, body: text.repeat(5) };
  await assert.rejects(
    local.fetchArticle(longer, () => true),
    /保留订阅内容/,
  );
  assert.equal(local.decorate([longer])[0].body, longer.body);
});
test("Smithsonian uses only its exact mapped image hostname and preserves the photographer's caption", () => {
  const { safeAddress } = require("../desktop/public-network.cjs");
  const check = (host, article = true) =>
    safeAddress(
      "198.18.128.18",
      host,
      "https://" + host + "/photo.jpg",
      article,
    );
  const cdn = "th-thumbnailer.cdn-si-edu.com";
  assert(check(cdn));
  assert(!check(cdn, false));
  assert(!check("unknown.cdn-si-edu.com"));
  assert(!check("prefix." + cdn));
  assert(!check(cdn + ".example.net"));
  const page = extract(
    '<article><div class="articleWrap"><figure><img src="https://' +
      cdn +
      '/photo.jpg"><figcaption>A horse. <span class="credit">Photo by A.</span></figcaption></figure><p>The story.</p><figure class="video"><img src="/player"></figure><section class="author-box"><p>Author profile</p></section></div></article>',
    "https://www.smithsonianmag.com/science/",
  );
  assert.equal(page.imgs.length, 1);
  assert.deepEqual(page.ps, ["A horse.", "The story."]);
  assert.equal(page.imgs[0][3], "Photo by A.");
  assert.equal(page.roles[page.imgs[0][0]], "caption");
});
test("animated WebP and GIF keep their layout even if the OS decoder cannot produce thumbnails", async (t) => {
  const webp = Buffer.alloc(30);
  webp.write("RIFF");
  webp.write("WEBPVP8X", 8);
  webp.writeUIntLE(1023, 24, 3);
  webp.writeUIntLE(767, 27, 3);
  const gif = Buffer.from("47494638396100018000", "hex");
  const get = async (url, kind) => ({
    url,
    bytes:
      kind === "article"
        ? Buffer.from(
            '<article><img src="/1"><p>' +
              "Text. ".repeat(60) +
              '</p><img src="/2"></article>',
          )
        : url.endsWith("1")
          ? webp
          : gif,
  });
  const local = scratchLibrary(t, {
    get,
    nativeImage: {
      createFromBuffer() {
        return { getSize: () => ({ width: 0, height: 0 }) };
      },
    },
  });
  await local.fetchArticle(story, () => true);
  const { reading } = local.decorate([story])[0];
  assert.deepEqual(
    reading.figures.map(({ width, height }) => [width, height]),
    [
      [1024, 768],
      [256, 128],
    ],
  );
  assert.match(
    await local.image({ key: reading.key, index: 1, thumbnail: true }),
    /^data:image\/gif/,
  );
});
