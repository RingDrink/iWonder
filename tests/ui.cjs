const { launch } = require("./launch.cjs");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const server = http.createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = JSON.parse(Buffer.concat(chunks));
  const generate = body.messages[0].content.includes("JSON");
  res.setHeader("Content-Type", "application/json");
  const content = generate
    ? JSON.stringify({
        title: "测试简报",
        summary: "水蒸气在哪里",
        topic: "气象",
        body: "水蒸气凝结成云。",
        concepts: [
          { title: "水蒸气", summary: "气态的水", body: "空气里有水蒸气。" },
        ],
      })
    : "这是离线测试返回的答案";
  res.end(JSON.stringify({ choices: [{ message: { content } }] }));
});
async function suite() {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const {
    app,
    page: p,
    resize,
    shot,
    errors,
    profile,
  } = await launch(undefined, process.argv[2]);
  try {
    const button = (name) =>
      p.getByRole("button", { name, exact: true }).first();
    const click = async (name) => button(name).click();
    const nav = (name) => p.locator("nav ." + name).click();
    const text = (s) => p.getByText(s, { exact: true }).first();
    const show = async (s) => text(s).waitFor();
    const call = (name, arg) =>
      p.evaluate(([name, arg]) => window.iw.call(name, arg), [name, arg]);
    const state = () => call("state");
    p.on("requestfailed", (req) => {
      const error = req.failure()?.errorText;
      console.log("Resource", error, req.url());
      if (error !== "net::ERR_ABORTED") errors.push([req.url(), error]);
    });
    const fit = async () => {
      assert.deepEqual(
        await p.evaluate(() =>
          [
            ...document.querySelectorAll(
              "main,.content,.chat,.lead,.prose,.story,nav",
            ),
          ]
            .filter((x) => x.scrollWidth > x.clientWidth + 1)
            .map((x) => x.className),
        ),
        [],
      );
    };
    await resize(1330, 900);
    await p.locator(".lead").waitFor();
    await fit();
    const img = await p.locator(".lead").evaluate(async (el) => {
      const image = new Image();
      image.src = getComputedStyle(el, ":before").backgroundImage.slice(5, -2);
      await image.decode();
      return image.width;
    });
    assert.equal(img, 1800);
    await shot("discover");
    assert.equal(
      await p
        .locator(".lead")
        .evaluate((el) => getComputedStyle(el, "::before").filter),
      "none",
    );
    await click("切换深色");
    await shot("discover-night");
    await click("切换浅色");
    await p.locator(".lead .term").click();
    await shot("peek");
    await click("深入了解");
    await show("事件视界");
    await p.locator(".prose .term").first().click();
    await click("深入了解");
    await show("引力");
    await click("返回");
    await show("事件视界");
    await click("返回");
    // Click the illustration itself. Save and inline terms have their own actions.
    const bounds = await p.locator(".lead").boundingBox();
    await p
      .locator(".lead")
      .click({ position: { x: bounds.width * 0.74, y: bounds.height * 0.54 } });
    await p.locator(".prose h1").filter({ hasText: "黑洞" }).waitFor();
    await shot("reader");
    await p.locator(".prose .term").first().click();
    await click("关闭注解");
    await p.locator('.tools [aria-label="收藏"]').click();
    await p
      .locator(".prose p")
      .last()
      .evaluate((el) => {
        const r = document.createRange();
        r.selectNodeContents(el);
        const s = getSelection();
        s.removeAllRanges();
        s.addRange(r);
      });
    await click("批注");
    await p.locator("dialog textarea").fill("**保存**这段话");
    await click("预览");
    await p.locator("dialog strong").waitFor();
    await click("完成");
    await nav("library");
    await click("笔记");
    await p.locator(".noteLine").click();
    await click("回到原文");
    await p.waitForFunction(() => CSS.highlights.has("note"));
    await shot("annotation");
    await click("提问");
    await shot("chat");
    await click("收起提问");
    await nav("topics");
    await shot("topics");
    await p.locator(".topic").filter({ hasText: "经济学" }).click();
    await shot("map");
    await p.locator(".branch>button").filter({ hasText: "实际利率" }).click();
    await p.locator(".example").scrollIntoViewIfNeeded();
    await p.locator(".example input").first().press("ArrowRight");
    await show("98.57 元");
    await shot("calculator");
    await nav("discover");
    await click("切换深色");
    await resize(390, 844);
    await fit();
    await shot("mobile");
    await p.locator(".lead .term").click();
    await shot("mobile-peek");
    await click("深入了解");
    await fit();
    await shot("mobile-read");
    await nav("settings");
    await click("浅色");
    await click("AI 服务");
    await fit();
    await p
      .locator(".setting")
      .filter({ hasText: "自定义兼容服务" })
      .getByText("配置")
      .click();
    await p
      .getByLabel("服务地址")
      .fill("http://127.0.0.1:" + server.address().port + "/v1");
    await p.getByLabel("模型 ID").fill("test-model");
    await click("保存并使用");
    await show("默认");
    await nav("inbox");
    await p.locator(".composer textarea").fill("云是怎样形成的？");
    await click("存入");
    await click("整理成简报");
    await click("确认收录");
    await click("测试简报");
    await click("提问");
    await p.locator(".chat textarea").fill("为什么");
    await click("发送");
    await show("这是离线测试返回的答案");
    await click("存为笔记");
    await click("完成");
    await click("收起提问");
    await p.keyboard.press("Control+k");
    await p.locator("input[type=search]").fill("凝结");
    await click("生成概念解释");
    await click("确认收录");
    await p.locator("h1").filter({ hasText: "凝结" }).waitFor();
    await nav("settings");
    await click("AI 服务");
    await click("移除");
    await click("确认移除");
    await p.locator(".badge").waitFor({ state: "detached" });
    await resize(1300, 870);
    await click("Agent");
    await p.getByText("独立授权 · 本机 MCP 或 HTTP").click();
    await p.getByLabel("Agent 名称", { exact: true }).fill("UI test");
    await p.getByLabel("信任此 Agent", { exact: false }).check();
    await click("生成授权");
    await p.locator("code").first().waitFor();
    const token = await p.locator("code").first().innerText();
    const { agent } = await state();
    const post = () =>
      fetch(agent.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
        },
        body: JSON.stringify(require("../examples/bundle.json")),
      });
    const response = await post();
    assert.equal(response.status, 200);
    await click("已保存");
    await click("撤销");
    await p.getByText("撤销", { exact: true }).waitFor({ state: "detached" });
    await nav("discover");
    await show("为什么夜晚的城市更暖？");
    await p.keyboard.press("Control+k");
    await p.locator("input[type=search]").fill("水蒸气");
    await show("水蒸气");
    if (process.platform === "win32") {
      const secret = "local-vault-test-" + require("node:crypto").randomUUID();
      await call("model", {
        id: "deepseek",
        model: "deepseek-flash",
        key: secret,
      });
      assert(!JSON.stringify(await state()).includes(secret));
      for (const name of fs
        .readdirSync(profile)
        .filter((n) => n.startsWith("reader.sqlite")))
        assert(
          !fs
            .readFileSync(path.join(profile, name))
            .includes(Buffer.from(secret)),
        );
      await call("remove", "deepseek");
      console.log("PASS Windows secure storage with temporary test value");
    }
    const snapshot = await state();
    assert.equal(snapshot.library.notes.length, 2);
    assert(snapshot.library.notes.some((n) => n.quote?.includes("橙色")));
    assert(snapshot.library.saved.includes("m87"));
    assert.equal(snapshot.active, null);
    assert(
      snapshot.items.some((x) => x.kind === "concept" && x.title === "凝结"),
    );
    assert.equal(snapshot.agent.grants.length, 0);
    assert(snapshot.items.some((i) => i.title === "测试简报"));
    const file = path.join(profile, "backup-test.json");
    await app.evaluate(({ dialog }, file) => {
      dialog.showSaveDialog = async () => ({ filePath: file });
      dialog.showOpenDialog = async () => ({ filePaths: [file] });
    }, file);
    await call("backup");
    assert(!fs.readFileSync(file, "utf8").includes(token));
    await Promise.all([
      call("save", { notes: [] }),
      call("save", { history: ["m87"] }),
    ]);
    const saved = (await state()).library;
    assert.deepEqual(saved.notes, []);
    assert.deepEqual(saved.history, ["m87"]);
    const restored = await call("readFile");
    await call("import", restored.pendingId);
    const rollback = path.join(profile, "before-restore.json");
    assert.deepEqual(
      JSON.parse(fs.readFileSync(rollback, "utf8")).library.notes,
      [],
    );
    await call("import", (await call("readFile")).pendingId);
    assert.equal(
      JSON.parse(fs.readFileSync(rollback, "utf8")).library.notes.length,
      2,
    );
    assert.deepEqual(
      fs.readdirSync(profile).filter((x) => x.startsWith("before-restore")),
      ["before-restore.json"],
    );
    await p.evaluate(() =>
      Promise.all([...document.images].map((img) => img.decode())),
    );
    await p.reload();
    await p.locator(".lead").waitFor();
    assert.deepEqual((await state()).library, snapshot.library);
    await p.evaluate(() =>
      Promise.all([...document.images].map((img) => img.decode())),
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS desktop, mobile, reader, notes, model, agent, backup, restore",
    );
  } finally {
    await app.close();
  }
  const reopened = await launch(profile, process.argv[2]);
  try {
    await reopened.page.locator(".lead").waitFor();
    assert.equal(
      await reopened.page.evaluate(
        async () => (await window.iw.call("state")).library.notes.length,
      ),
      2,
    );
    console.log("PASS persisted after process restart");
  } finally {
    await reopened.app.close();
  }
}
suite()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => server.close());
