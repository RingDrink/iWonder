const { launch } = require("./launch.cjs");
const path = require("node:path");
const fs = require("node:fs");
const assert = require("node:assert/strict");
async function run() {
  const {
    app,
    page: p,
    shot,
    errors,
    profile,
  } = await launch(undefined, process.argv[2]);
  const inbox = path.join(profile, "incoming");
  fs.mkdirSync(inbox);
  try {
    const click = (name) =>
      p.getByRole("button", { name, exact: true }).first().click();
    const state = () => p.evaluate(() => window.iw.call("state"));
    await p.locator(".lead").waitFor();
    if (process.env.IW_NETWORK_TEST === "1") {
      await click("订阅源");
      await click("Solidot");
      await click("添加");
      await click("全部刷新");
      await p.locator(".feedLine").first().waitFor({ timeout: 21000 });
      const count = await p.locator(".feedLine").count();
      await p.locator(".feedLine input").first().check();
      await click("预览收录 · 1");
      await click("确认收录");
      await p.locator(".lead").waitFor();
      await p.waitForFunction(async () =>
        (await window.iw.call("state")).items.some((x) =>
          x.id.startsWith("feed-"),
        ),
      );
      await p.locator(".lead h2 button").click();
      assert((await state()).items[0].url.startsWith("https://"));
      await p.locator(".prose .source").waitFor();
      console.log("PASS live RSS through UI, entries shown", count);
    }
    await app.evaluate(({ dialog }, folder) => {
      dialog.showOpenDialog = async () => ({ filePaths: [folder] });
    }, inbox);
    await p.locator("nav .settings").click();
    await click("Agent");
    if (process.platform === "darwin") {
      await app.evaluate(({ shell }) => {
        shell.openExternal = async (url) => {
          global.trialUrl = url;
        };
      });
      await click("打开 Grok Bot");
      await p.getByText("查看投递", { exact: true }).waitFor();
      const url = new URL(await app.evaluate(() => global.trialUrl));
      assert.equal(
        url.protocol + "//" + url.host + url.pathname,
        "grokbot://app/v1/prompt",
      );
      const prompt = url.searchParams.get("text");
      assert(prompt.length <= 1000);
      const sample = JSON.parse(prompt.match(/\{"version":1.*\}/)[0]);
      const trial = await state();
      assert.equal(trial.folder, path.join(profile, "iWonder-Inbox"));
      assert.equal(trial.trustedFolder, false);
      const name = sample.items[0].id + ".json";
      fs.writeFileSync(path.join(trial.folder, name), JSON.stringify(sample));
      await p.getByText("Bot 无法写入 Mac？粘贴它返回的稿件").click();
      await p.getByLabel("试稿 JSON").fill('{"format":"iwonder-1"}');
      await click("预览试稿");
      await p.getByRole("alert").filter({ hasText: "仅接收一篇" }).waitFor();
      await p.getByLabel("试稿 JSON").fill(JSON.stringify(sample));
      await click("预览试稿");
      await click("取消");
      await click("查看投递");
      await click(name);
      await p.getByText("确认收录", { exact: true }).waitFor();
      assert(!(await state()).items.some((x) => x.id === sample.items[0].id));
      await click("取消");
      await p.locator("nav .settings").click();
      await click("Agent");
      console.log(
        "PASS Grok trial link, isolated folder, paste and file review",
      );
    }
    await click("选择目录");
    await p.getByText(inbox, { exact: true }).waitFor();
  } finally {
    await app.close();
  }
  fs.copyFileSync("examples/bundle.json", path.join(inbox, "queued.json"));
  fs.writeFileSync(
    path.join(inbox, "article.md"),
    "# 私人手记\n\n这是手记正文。",
  );
  const next = await launch(profile, process.argv[2]);
  try {
    const page = next.page;
    const count = await page.evaluate(
      async () => (await window.iw.call("state")).items.length,
    );
    for (const name of ["queued.json", "article.md"]) {
      await page.locator("nav .inbox").click();
      await page.getByText(name, { exact: true }).click();
      await page.getByText("确认收录", { exact: true }).click();
      await page.locator(".lead").waitFor();
    }
    assert.equal(
      await page.evaluate(
        async () => (await window.iw.call("state")).items.length,
      ),
      count + 3,
    );
    await page.locator("nav .inbox").click();
    await page.getByText("queued.json", { exact: true }).click();
    await page.getByText(/跳过 2 条/).waitFor();
    await page.locator("dialog").getByText("取消").click();
    await page.getByText("article.md", { exact: true }).click();
    await page.getByText(/跳过 1 条/).waitFor();
    await page.locator("dialog").getByText("取消").click();
    const trusted = path.join(profile, "trusted-inbox");
    fs.mkdirSync(trusted);
    await next.app.evaluate(({ dialog }, folder) => {
      dialog.showOpenDialog = async () => ({ filePaths: [folder] });
    }, trusted);
    await page.locator("nav .settings").click();
    await page.getByRole("button", { name: "Agent", exact: true }).click();
    await page.getByRole("button", { name: "选择目录", exact: true }).click();
    await page.getByText(trusted, { exact: true }).waitFor();
    await page.getByLabel(/信任目录并自动收录/).click();
    await page
      .getByLabel(/信任目录并自动收录/)
      .and(page.locator(":checked"))
      .waitFor();
    await page.waitForFunction(
      async () => !!(await window.iw.call("state")).trustedFolder,
    );
    assert.deepEqual([...errors, ...next.errors], []);
    console.log(
      "PASS pending content with app closed, launch, select, Markdown and JSON, dedup",
    );
  } finally {
    await next.app.close();
  }
  const batch = structuredClone(require("../examples/bundle.json"));
  batch.items = [
    {
      ...batch.items[0],
      id: "trusted-while-closed",
      title: "关机时收到的公开样例",
      links: [],
      contexts: {},
    },
  ];
  fs.writeFileSync(
    path.join(profile, "trusted-inbox", "one.json"),
    JSON.stringify(batch),
  );
  const reloaded = await launch(profile, process.argv[2]);
  try {
    const p = reloaded.page;
    await p
      .locator(".lead h2 button")
      .filter({ hasText: batch.items[0].title })
      .waitFor();
    const rows = () =>
      p.evaluate(async () =>
        (await window.iw.call("state")).items.filter(
          (x) => x.id === "trusted-while-closed",
        ),
      );
    assert.equal((await rows()).length, 1);
    await p.getByRole("button", { name: "刷新信息流", exact: true }).click();
    await p.waitForFunction(
      () => !document.querySelector('[aria-label="刷新信息流"]').disabled,
      null,
      { timeout: 30000 },
    );
    assert.equal((await rows()).length, 1);
    // A new file can sort below the first 100 names (e.g. a different agent prefix).
    const dir = path.join(profile, "trusted-inbox");
    for (let i = 0; i < 105; i++)
      fs.writeFileSync(
        path.join(dir, "z-" + i + ".json"),
        JSON.stringify(batch),
      );
    const update = structuredClone(batch);
    update.items[0].id = "late-entry";
    update.items[0].title = "新增的一条供稿";
    fs.writeFileSync(path.join(dir, "a-new.json"), JSON.stringify(update));
    const refresh = () => p.evaluate(() => window.iw.call("reload"));
    const late = () =>
      p.evaluate(async () =>
        (await window.iw.call("state")).items.filter(
          (x) => x.id === "late-entry",
        ),
      );
    await refresh();
    await refresh();
    assert.equal(
      (await late()).length,
      1,
      "trusted intake must reach entries past the 100-file preview",
    );
    update.items[0].title = "修改后的一条供稿";
    fs.writeFileSync(path.join(dir, "a-new.json"), JSON.stringify(update));
    await refresh();
    await refresh();
    assert.deepEqual(
      (await late()).map((x) => x.title),
      [update.items[0].title],
    );
    assert.equal((await refresh()).count, 0);
    console.log("PASS trusted inbox beyond 100 names, edits and no duplicates");
    assert.deepEqual(reloaded.errors, []);
    console.log(
      "PASS trusted folder auto-intake on restart and duplicate prevention",
    );
  } finally {
    await reloaded.app.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
