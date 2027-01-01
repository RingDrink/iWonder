const path = require("node:path"),
  fs = require("node:fs"),
  assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
if (fs.existsSync("artifacts/pwb"))
  process.env.PLAYWRIGHT_BROWSERS_PATH = path.resolve("artifacts/pwb");
const pw = require("playwright");
async function check(engine) {
  const browser = await pw[engine].launch(
    engine === "chromium"
      ? { channel: process.env.IW_BROWSER || "chrome" }
      : {},
  );
  const p = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 375, height: 812 },
    reducedMotion: "reduce",
    offline: true,
  });
  const errors = [];
  p.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e.message.slice(0, 190));
  });
  p.on("console", (m) => {
    if (m.type() === "error") console.error(m.text().slice(0, 180));
  });
  p.setDefaultTimeout(6500);
  await p.addInitScript(() => {
    window.webkit = {
      messageHandlers: {
        iw: {
          postMessage: (m) => {
            if (m.method === "ready") window.ready = true;
          },
        },
      },
    };
  });
  try {
    await p.goto(pathToFileURL(path.resolve("mobile/ios/web/index.html")).href);
    await p.locator(".lead").waitFor();
    assert.equal(await p.evaluate(() => !!window.ready), true);
    await p.locator(".lead .term").tap();
    await p.locator(".peek .link").tap();
    await p.locator(".prose").waitFor();
    await p.locator("nav .library").tap();
    const click = (name) =>
      p.getByRole("button", { name, exact: true }).first().tap();
    await click("随手记");
    await p.locator("dialog textarea").fill("local rendering");
    await click("完成");
    await p.reload();
    await p.locator("nav .library").tap();
    await click("笔记");
    await p
      .locator(".noteLine")
      .filter({ hasText: "local rendering" })
      .waitFor();
    assert.deepEqual(errors, []);
    console.log(
      "PASS bundled file assets, touch and restart on desktop " +
        engine +
        " (not native iOS)",
    );
  } catch (e) {
    console.error((await p.locator("body").innerText()).slice(0, 220));
    throw e;
  } finally {
    await browser.close();
  }
}
(async () => {
  await check("chromium");
  if (fs.existsSync(pw.webkit.executablePath())) await check("webkit");
})().catch((e) => {
  console.error(String(e).slice(0, 620));
  process.exitCode = 1;
});
