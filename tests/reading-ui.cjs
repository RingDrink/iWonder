// Exercise the desktop renderer without launching Electron or touching a profile.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { initial } = require("../desktop/schema.cjs");

module.exports = async function readingUI(browser) {
  const p = await browser.newPage({ viewport: { width: 1140, height: 780 } });
  try {
    const errors = [];
    p.setDefaultTimeout(5000);
    p.on("pageerror", (e) => errors.push(e.message));
    const root = path.resolve("dist");
    await p.route("**/*", (route) => {
      const url = new URL(route.request().url());
      const file = path.resolve(root, "." + url.pathname);
      return url.origin === "https://reader.test" &&
        file.startsWith(root + path.sep) &&
        fs.existsSync(file)
        ? route.fulfill({ path: file })
        : route.abort();
    });
    const paragraphs = [
      "Light",
      "Sunrise",
      "Light travels.",
      ...Array(18).fill("A longer paragraph about the blue sky. ".repeat(4)),
      "Sunset",
      "What changes at sunset?",
      "x + y",
      "Endnotes",
      "Reference",
    ];
    const chinese = [
      "光",
      "日出",
      "光在传播。",
      ...Array(18).fill("一段介绍蓝天的文字。".repeat(4)),
      "日落",
      "日落时有什么变化？",
      "x + y",
      "尾注",
      "资料",
    ];
    const story = {
      id: "feed-example",
      title: "天空",
      source: "Example",
      url: "https://example.org/story",
      summary: "日出与日落。",
      kind: "event",
      rssSource: true,
      body: paragraphs.join("\n\n"),
      topics: ["科学"],
      links: [],
      translation: chinese.join("\n\n"),
      reading: {
        format: "原文",
        key: "example",
        figures: [],
        gaps: [{ after: 1, slot: 0, alt: "sky" }],
        roles: {
          0: "heading",
          1: "caption",
          21: "heading",
          23: "equation",
          24: "heading",
        },
      },
    };
    const state = {
      items: [
        {
          ...story,
          id: "feed-media",
          url: "https://example.org/sounds/play/id",
          title: "旧节目",
          summary: "A discussion of the Evening Horizon.",
          reading: {
            format: "音频介绍",
            figures: [],
            originalTitle: "The Listening Room",
          },
          featured: true,
        },
        {
          ...story,
          id: "feed-preview",
          title: "旧摘要",
          reading: {
            format: "仅摘要",
            figures: [],
            originalTitle: "Evening Horizon",
          },
        },
        story,
      ],
      library: { ...initial, saved: ["feed-media", "feed-preview"] },
      models: [],
      queue: [],
      versions: [],
      vault: {},
      agent: { grants: [] },
      cloud: {},
    };
    const image =
      "data:image/webp;base64," + fs.readFileSync("public/m87.webp", "base64");
    await p.addInitScript(
      ({ state, image }) => {
        window.iw = {
          listen: () => () => {},
          call: async (name, id) => {
            if (name === "loadReading") {
              const item = state.items.find((x) => x.id === id);
              item.reading = {
                ...item.reading,
                figures: [{ after: 1, alt: "sky", width: 480, height: 320 }],
                gaps: undefined,
              };
            }
            if (name === "state") return structuredClone(state);
            return name === "readingImage" ? image : true;
          },
        };
      },
      { state, image },
    );
    await p.goto("https://reader.test/index.html");
    const click = (name) =>
      p.getByRole("button", { name, exact: true }).first().click();
    await p.locator(".lead h2 button").waitFor();
    assert.equal(await p.locator(".lead h2 button").innerText(), story.title);
    assert.equal(await p.locator(".story").count(), 0);
    await p.locator(".lead h2 button").click();
    assert.equal(await p.locator("figcaption .translated").innerText(), "日出");
    await click("重试缺失插图");
    await p.locator(".readingFigure img").waitFor();
    assert.equal(await p.locator(".figureGap").count(), 0);
    assert.equal(await p.locator("figcaption .translated").innerText(), "日出");
    await click("放大图片 · sky");
    await click("查看细节");
    await p.locator("dialog.actualSize").waitFor();
    await p.keyboard.press("Escape");
    const target = p.locator('[data-paragraph="12"]');
    await target.evaluate((el) => el.scrollIntoView({ block: "start" }));
    const start = await target.evaluate((el) => el.getBoundingClientRect().top);
    for (const name of ["译文", "正文", "对照", "增大字号"]) {
      await click(name);
      const top = await target.evaluate((el) => el.getBoundingClientRect().top);
      assert(Math.abs(top - start) < 4, name + " moved the current paragraph");
    }
    await click("文章目录");
    assert(
      await p
        .locator(".articleContents")
        .evaluate((el) => el.clientWidth >= el.parentElement.clientWidth * 0.8),
    );
    await p.locator(".articleContents .file").nth(1).click();
    await p.waitForFunction(
      () =>
        document.querySelector('[data-paragraph="21"]').getBoundingClientRect()
          .top < 240,
    );
    assert.equal(await p.locator(".equation .katex").count(), 1);
    assert.equal(await p.locator(".endnotes[open]").count(), 0);
    await p.setViewportSize({ width: 390, height: 844 });
    assert(
      await p
        .locator("main")
        .evaluate((el) => el.scrollWidth === el.clientWidth),
    );
    await p.setViewportSize({ width: 1140, height: 780 });
    await click("搜索内容");
    const search = p.getByRole("searchbox");
    await search.fill("evening horizon");
    const titles = p.locator(".story h3");
    await titles.first().waitFor();
    assert.deepEqual(await titles.allTextContents(), ["旧摘要", "旧节目"]);
    assert.equal(
      await p
        .locator(".story")
        .first()
        .getByText("Evening Horizon", { exact: true })
        .count(),
      1,
    );
    await click("旧摘要");
    assert.match(
      await p.locator(".readingNotice").innerText(),
      /来源仅提供预览/,
    );
    await click("书架");
    await search.fill("listening room");
    await click("旧节目");
    assert.match(
      await p.locator(".readingNotice").innerText(),
      /节目介绍，已移出推荐/,
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS illustrated desktop reading, programme filtering, bilingual anchoring, chapters and equations",
    );
  } finally {
    await p.close();
  }
};
