const { chromium } = require("playwright");
const { pathToFileURL } = require("node:url");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { mergeProgress, initial } = require("../desktop/core.cjs");
async function run() {
  const browser = await chromium.launch({
    channel: process.env.IW_BROWSER || "chrome",
    headless: true,
  });
  try {
    const p = await browser.newPage({
      viewport: { width: 393, height: 852 },
      isMobile: true,
      hasTouch: true,
      offline: true,
      reducedMotion: "reduce",
    });
    p.setDefaultTimeout(5000);
    const errors = [];
    p.on("pageerror", (e) => {
      errors.push(e.message);
      console.log(e.message);
    });
    p.on("console", (m) => {
      if (m.type() === "error") {
        console.log(m.text().slice(0, 200));
        errors.push(m.text());
      }
    });
    await p.goto(pathToFileURL(path.resolve("release/iWonder.html")).href);
    await p.locator(".lead").waitFor();
    await p.evaluate(() =>
      Promise.all([...document.images].map((i) => i.decode())),
    );
    fs.mkdirSync("artifacts", { recursive: true });
    await p.screenshot({ path: "artifacts/portable.png" });
    await p.locator(".lead .term").tap();
    await p.locator(".peek .link").tap();
    await p.locator('.tools [aria-label="收藏"]').tap();
    await p.locator('.tools [aria-label="写笔记"]').tap();
    await p.locator("dialog textarea").fill("离线测试");
    await p.getByText("完成", { exact: true }).tap();
    await p.reload();
    await p.locator("nav .settings").tap();
    await p.getByText("数据", { exact: true }).tap();
    const down = p.waitForEvent("download");
    await p.getByText("导出阅读记录").tap();
    const data = JSON.parse(fs.readFileSync(await (await down).path(), "utf8"));
    assert.equal(data.notes[0].text, "离线测试");
    assert.equal(data.saved[0], "horizon");
    const items = require("../desktop/seed.json").items;
    const { next, stats } = mergeProgress(data, items, initial);
    assert.deepEqual(stats, {
      progress: true,
      notes: 1,
      words: 0,
      saved: 1,
      history: 1,
    });
    assert.equal(mergeProgress(data, items, next).stats.notes, 0);
    assert.deepEqual(errors, []);
    console.log(
      "PASS offline browser, touch, diagrams, portable notes and merge",
    );
    await require("./reading-ui.cjs")(browser);
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
