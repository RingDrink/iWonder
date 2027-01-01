const { launch } = require("./launch.cjs");
const assert = require("node:assert/strict");
async function test() {
  const {
    page: p,
    errors,
    app,
    shot,
    profile,
  } = await launch(undefined, process.argv[2]);
  const click = (text, root = p) =>
    root.getByRole("button", { name: text, exact: true }).first().click();
  const state = () => p.evaluate(() => window.iw.call("state"));
  let count;
  try {
    await click("订阅源");
    await click("添加组合");
    await p.getByText("已订阅 3 个来源", { exact: true }).waitFor();
    assert.equal((await state()).library.feeds.length, 3);
    await click("填充发现页");
    await p.locator(".lead.plainLead").waitFor({ timeout: 35000 });
    const s = await state();
    const items = s.items.filter((x) => x.id.startsWith("feed-"));
    count = items.length;
    assert(count > 1);
    const sources = new Set(items.map((x) => x.source));
    assert.equal(new Set(items.map((x) => x.id)).size, count);
    console.log(
      "PASS live starter feeds",
      count,
      "items",
      sources.size,
      "sources",
    );
    await p.mouse.move(30, 24);
    await shot("beta-feeds");
    for (const theme of ["切换深色", "切换浅色"]) {
      await p.locator(".plainLead h2 button").hover();
      const ratio = await p.locator(".plainLead").evaluate((el) => {
        const lum = (color) =>
          Array.from(color.matchAll(/\d+/g))
            .slice(0, 3)
            .map((m) => Number(m[0]) / 255)
            .reduce(
              (v, n, i) =>
                v +
                [0.2126, 0.7152, 0.0722][i] *
                  (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4),
              0,
            );
        const b = lum(getComputedStyle(el).backgroundColor);
        return Math.min(
          ...["h2 button", "p", ".meta", ".kicker"].map((name) => {
            const t = lum(getComputedStyle(el.querySelector(name)).color);
            return (Math.max(t, b) + 0.05) / (Math.min(t, b) + 0.05);
          }),
        );
      });
      assert(ratio >= 4.5, "reading contrast " + ratio);
      console.log("PASS lead contrast", ratio.toFixed(2));
      await click(theme);
    }
    const newest = [...items].sort((a, b) => b.date.localeCompare(a.date))[0];
    assert.equal(await p.locator(".lead h2 button").innerText(), newest.title);
    await p.locator(".lead h2 button").click();
    await p.locator(".prose .source").waitFor();
    await click("收录");
    assert(await p.getByLabel("保留原文", { exact: true }).isChecked());
    await click("确认收录");
    await p.locator(".articleOps").getByText("已收录到书架").waitFor();
    const kept = (await state()).items[0];
    assert.equal(kept.original, newest.body);
    assert.equal(kept.url, newest.url);
    await p.locator("nav .discover").click();
    await click("刷新信息流");
    await p.waitForFunction(
      () => !document.querySelector('[aria-label="刷新信息流"]').disabled,
      null,
      { timeout: 35000 },
    );
    const next = (await state()).items.filter((x) => x.id.startsWith("feed-"));
    assert(next.length >= count);
    assert.equal(new Set(next.map((x) => x.url)).size, next.length);
    assert.deepEqual(errors, []);
  } catch (e) {
    console.log(
      (await p.locator("main").innerText()).slice(0, 280),
      await p.locator(".toast").allInnerTexts(),
    );
    await shot("feed-fail");
    throw e;
  } finally {
    await app.close();
  }
  const restart = await launch(profile, process.argv[2]);
  try {
    await restart.page.locator("nav .library").click();
    await click("已收录", restart.page);
    const s = await restart.page.evaluate(() => window.iw.call("state"));
    assert(s.library.kept.length === 1);
    assert.equal(s.library.feeds.length, 3);
    await restart.page.locator(".story h3").first().waitFor();
    assert(
      (await restart.page.locator("main").innerText()).includes(
        s.items.find((x) => x.id === s.library.kept[0]).title,
      ),
    );
    console.log(
      "PASS real unattended refresh, open, keep original, dedup and relaunch",
    );
  } finally {
    await restart.app.close();
  }
}
test().catch((e) => {
  console.error(e.message.slice(0, 380), e.stack?.split("\n").slice(-2));
  process.exitCode = 1;
});
