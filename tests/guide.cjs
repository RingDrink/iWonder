const { chromium } = require("playwright");
const { pathToFileURL } = require("node:url");
const path = require("node:path");
const assert = require("node:assert/strict");
async function run() {
  const browser = await chromium.launch({
    channel: process.env.IW_BROWSER || "chrome",
    headless: true,
  });
  try {
    for (const [width, colorScheme] of [
      [1240, "light"],
      [390, "dark"],
    ]) {
      const page = await browser.newPage({
        viewport: { width, height: 880 },
        colorScheme,
        offline: true,
      });
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("request", (r) => {
        if (/^https?:/.test(r.url())) errors.push("Not offline");
      });
      await page.goto(
        pathToFileURL(
          path.resolve(process.argv[2] || "release/iWonder-Guide.html"),
        ).href,
      );
      assert(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth &&
            document.images.length === 7 &&
            [...document.images].every(
              (x) => x.complete && x.naturalWidth > 20,
            ),
        ),
      );
      await page.screenshot({ path: "artifacts/guide-" + width + ".png" });
      for (const a of await page.locator("nav a").all()) {
        await a.click();
        assert.equal(new URL(page.url()).hash, await a.getAttribute("href"));
      }
      await page.getByText("我想让 Agent 每天供稿").click();
      assert(await page.getByText(/专用投递目录/).isVisible());
      await page.getByRole("link", { name: /回到顶部/ }).click();
      assert.equal(await page.evaluate(() => scrollY), 0);
      assert.deepEqual(errors, []);
      await page.close();
    }
    console.log(
      "PASS standalone guide, offline images, five anchors, details and mobile layout",
    );
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
