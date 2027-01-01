const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http");
const { launch } = require("./launch.cjs");
const sample = require("../examples/bundle.json");
const results = [];
function success(t) {
  results.push(t);
  console.log("PASS", t);
}
async function test() {
  const received = [];
  const server = http.createServer(async (req, res) => {
    if (req.url.endsWith("/models")) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ data: [{ id: "stream" }, { id: "other" }] }));
      return;
    }
    const chunks = [];
    for await (const part of req) chunks.push(part);
    const body = JSON.parse(Buffer.concat(chunks));
    received.push(body);
    const reply = body.messages[0].content.includes("信息流编辑")
      ? JSON.stringify({
          items: [
            {
              id: "feed-fixture",
              title: "测试中文精选",
              summary: "一条中文导读。",
            },
          ],
        })
      : body.messages[0].content.includes("只翻译")
        ? "太阳系中有八颗行星。"
        : body.messages[0].content.includes("专题页面")
          ? JSON.stringify({
              body: "一份测试专题",
              summary: "简要比较",
              blocks: [
                {
                  type: "timeline",
                  title: "从观测开始",
                  points: [
                    { when: "2019", label: "首张黑洞照片", target: "m87" },
                  ],
                },
                {
                  type: "table",
                  title: "对象",
                  rows: [
                    ["名称", "用途"],
                    ["引力", "理解轨道"],
                  ],
                },
              ],
            })
          : body.messages[0].content.includes("二级摘要")
            ? JSON.stringify({
                title: "对话生成文章",
                body: "通胀影响购买力。",
                topic: "经济学",
                summary: "这是精简的概要。",
                concepts: [{ title: "通胀", body: "样例", summary: "概念" }],
              })
            : "回答包含 $x^2$ 和 **Markdown**";
    if (body.stream) {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      res.write(
        "data: " +
          JSON.stringify({ choices: [{ delta: { content: "第一段" } }] }) +
          "\n\n",
      );
      if (body.messages.at(-1).content.includes("取消这个问题")) return;
      setTimeout(
        () =>
          res.end(
            "data: " +
              JSON.stringify({ choices: [{ delta: { content: reply } }] }) +
              "\n\ndata: [DONE]\n\n",
          ),
        120,
      );
    } else {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ choices: [{ message: { content: reply } }] }));
    }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const {
    app,
    page: p,
    profile,
    resize,
    shot,
    errors,
  } = await launch(undefined, process.argv[2]);
  const state = () => call("state");
  const call = (n, arg) =>
    p.evaluate(([n, arg]) => window.iw.call(n, arg), [n, arg]);
  const button = (name, root = p) =>
    root.getByRole("button", { name, exact: true }).first();
  const click = (name, root = p) => button(name, root).click();
  const nav = (k) => p.locator("nav ." + k).click();
  const log = p.locator(".chat");
  const type = (t) => log.locator("textarea").fill(t);
  const waitText = (t) => p.getByText(t, { exact: true }).first().waitFor();
  p.setDefaultTimeout(6000);
  try {
    await resize(1320, 860);
    await call("model", {
      id: "custom",
      model: "stream",
      base: "http://127.0.0.1:" + server.address().port + "/v1",
    });
    await p.reload();
    await click("AI 对话");
    assert.equal(await p.locator(".contextTokens button").count(), 0);
    await p.locator(".lead h2 button").click();
    await log.waitFor();
    await click("提问");
    await p.locator(".contextTokens button").click();
    await click("收起提问");
    await click("AI 对话");
    assert.equal(await p.locator(".contextTokens button").count(), 0);
    await type("没有引用的提问");
    await click("发送");
    await log.locator(".katex").first().waitFor();
    assert.equal(received[0].stream, true);
    assert.deepEqual(JSON.parse(received[0].messages.at(-1).content).材料, []);
    assert(!JSON.stringify(received[0]).includes("黑洞"));
    await click("添加引用");
    await log.locator("input[type=search]").fill("通胀");
    await log
      .locator(".pickRows button")
      .filter({ hasText: "通货膨胀" })
      .first()
      .click();
    await type("为什么呢");
    await click("发送");
    await log.locator(".assistant").nth(1).locator("strong").waitFor();
    assert(JSON.stringify(received[1]).includes("通货膨胀"));
    assert(received[1].messages.length >= 4);
    await type("取消这个问题");
    await click("发送");
    await log
      .locator(".assistant")
      .last()
      .filter({ hasText: "第一段" })
      .waitFor();
    await click("停止");
    await log.locator(".error").waitFor();
    assert.equal((await state()).library.chats[0].messages.length, 4);
    await type("");
    await click("收录对话");
    assert(await p.getByLabel("保留原文", { exact: true }).isChecked());
    await p.getByLabel("保留原文", { exact: true }).uncheck();
    await click("确认收录");
    await p.locator(".prose h1").filter({ hasText: "对话生成文章" }).waitFor();
    const entry = (await state()).items.find((x) => x.title === "对话生成文章");
    assert.equal(entry.original, undefined);
    assert.deepEqual(entry.links, ["inflation"]);
    assert.equal(entry.kind, "article");
    await click("新对话");
    await click("对话历史");
    await log.locator(".openChat").first().click();
    assert.equal(await log.locator(".assistant").count(), 2);
    await click("对话历史");
    await click("重命名", log);
    await log.getByLabel("对话名称").fill("问题归档");
    await log.getByLabel("对话名称").press("Enter");
    await log.locator(".openChat").first().click();
    await shot("beta-summary");
    await click("收起提问");
    success(
      "global chat, explicit removable context, streaming, cancel, math, history and summary without original",
    );
    await nav("library");
    await click("随手记");
    await p.locator("dialog textarea").fill("# 私人笔记\n\n我来记录通胀");
    const sent = received.length;
    await click("收录", p.locator("dialog"));
    await click("确认收录");
    await p.locator(".prose .doc").waitFor();
    assert.equal(received.length, sent);
    assert.equal(
      (await state()).items.find((x) => x.source === "我的笔记").body,
      "# 私人笔记\n\n我来记录通胀",
    );
    success("note stays verbatim, no model called");
    await nav("topics");
    await click("创建专题");
    const modal = p.locator("dialog[open]");
    await modal.getByLabel("专题名称").fill("观测与引力");
    await modal.getByRole("searchbox").fill("黑洞");
    await modal.locator(".materialList button").first().click();
    await modal.getByRole("searchbox").fill("引力");
    await modal
      .locator(".materialList button")
      .filter({ hasText: "引力" })
      .first()
      .click();
    await modal.getByLabel("专题说明").fill("综合材料，按时间排列");
    await shot("beta-builder");
    await click("预览专题");
    await modal.getByText("从观测开始", { exact: true }).waitFor();
    const materials = JSON.parse(
      received.at(-1).messages.at(-1).content,
    ).materials;
    assert.equal(materials.length, 2);
    assert(!JSON.stringify(materials).includes("私人笔记"));
    await click("确认收录");
    await p.locator(".prose .timeline .point").click();
    await p.locator(".prose h1").filter({ hasText: "黑洞" }).waitFor();
    await nav("topics");
    await p.locator(".topic").filter({ hasText: "观测与引力" }).first().click();
    await click("补充专题");
    await modal.locator("input[type=checkbox]").uncheck();
    await modal.getByLabel("专题说明").fill("我的专题导语");
    await modal.getByRole("searchbox").fill("贝尔不等式");
    await modal.locator(".materialList button").first().click();
    await click("预览专题");
    await click("更新内容");
    await click("确认覆盖");
    await p.locator(".prose p").filter({ hasText: "我的专题导语" }).waitFor();
    assert.equal(
      (await state()).items.filter((x) => x.title === "观测与引力").length,
      1,
    );
    assert.equal(received.length, sent + 1);
    success(
      "selected-source AI subject, linked timeline, review, manual supplement and revision",
    );
    const sampleFeed = {
      kind: "event",
      id: "feed-fixture",
      title: "The Solar System",
      source: "sample",
      date: "2026-10-01",
      topics: ["天文"],
      body: "There are eight planets in our solar system.",
      summary: "The planets in the solar system.",
      url: "https://example.com/space",
    };
    const pending = await call("select", [sampleFeed]);
    await call("import", pending.pendingId);
    await p.reload();
    await click("AI 精选");
    await click("生成精选");
    await click("测试中文精选");
    await p
      .locator(".prose h1")
      .filter({ hasText: "The Solar System" })
      .waitFor();
    await p
      .locator("blockquote")
      .filter({ hasText: "一条中文导读。" })
      .waitFor();
    await click("AI 翻译");
    await p.locator(".translated").waitFor();
    const current = await state();
    assert.equal(
      current.items.find((x) => x.id === sampleFeed.id).body,
      sampleFeed.body,
    );
    assert(current.library.translations[sampleFeed.id].text.includes("行星"));
    await p.reload();
    const before = received.length;
    await click("测试中文精选");
    await click("对照");
    await p.locator(".translated").waitFor();
    assert.equal(before, received.length);
    await nav("discover");
    await click("AI 精选");
    await click("恢复原始信息流");
    await p
      .locator(".lead h2 button")
      .filter({ hasText: "The Solar System" })
      .waitFor();
    success(
      "AI RSS digest preserves source and toggles off, bilingual translation cache survives restart",
    );
    const vault = path.join(profile, "sample-vault");
    fs.mkdirSync(vault);
    const raw = "---\naliases: [金币, Gilt]\n---\n黄金笔记正文";
    fs.writeFileSync(path.join(vault, "Gold.md"), raw);
    fs.copyFileSync("public/bell.webp", path.join(vault, "Picture.webp"));
    fs.writeFileSync(
      path.join(vault, "Index.md"),
      "# 目录\n\n[[金币|黄金的来源]]\n\n[原始链接](Gold.md)\n\n![[Picture.webp]]",
    );
    await app.evaluate(({ dialog }, folder) => {
      dialog.showOpenDialog = async () => ({ filePaths: [folder] });
    }, vault);
    await nav("library");
    await click("资料库");
    await p.locator(".vaultModes button").first().click();
    await click("连接资料库");
    await click("Index");
    await p.locator(".docPicture").waitFor();
    assert(
      await p.locator(".docPicture").evaluate(async (img) => {
        await img.decode();
        return (
          img.naturalWidth > 100 && getComputedStyle(img).filter === "none"
        );
      }),
    );
    await button("原始链接").waitFor();
    await shot("beta-vault-image");
    await click("黄金的来源");
    await p.locator(".prose h1").filter({ hasText: "Gold" }).waitFor();
    await p.getByText("反向链接", { exact: true }).waitFor();
    await click("返回");
    await click("返回");
    await p.getByLabel("将笔记和收录内容写到", { exact: false }).click();
    await click("开启写入");
    await p.waitForFunction(
      async () => !!(await window.iw.call("state")).vault?.write,
    );
    const dir = path.join(vault, "iWonder");
    assert(fs.readdirSync(dir).some((f) => f.startsWith("note-")));
    assert.equal(fs.readFileSync(path.join(vault, "Gold.md"), "utf8"), raw);
    fs.writeFileSync(path.join(vault, "Gold.md"), raw + "\n来自外部的编辑");
    await p.waitForFunction(
      async () =>
        (await window.iw.call("state")).items.some((x) =>
          x.body.includes("来自外部的编辑"),
        ),
      {},
      { timeout: 8000 },
    );
    await shot("beta-vault");
    success(
      "Vault preview, link aliases, back references, read-only by default and isolated writes",
    );
    const token = await call("grant", {
      name: "editor",
      read: true,
      trusted: false,
      update: true,
    });
    const { agent } = await state();
    const send = (data, t = token) =>
      fetch(agent.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + t,
        },
        body: JSON.stringify(data),
      });
    const read = await (
      await fetch(agent.url, { headers: { Authorization: "Bearer " + token } })
    ).text();
    assert(
      !read.includes("私人笔记") &&
        !read.includes("黄金笔记正文") &&
        !read.includes("这是精简的概要"),
    );
    assert.equal((await (await send(sample)).json()).queued, 2);
    await nav("inbox");
    await click("预览供稿");
    await click("确认收录");
    await waitText(sample.items[0].title);
    const change = structuredClone(sample);
    change.items[0].update = "今天的新进展";
    await send(change);
    await nav("inbox");
    await click("预览供稿");
    await click("更新内容");
    await click("确认覆盖");
    await p.locator(".lead h2 button").click();
    await p.locator(".articleOps summary").click();
    await p.locator(".articleOps .file").click();
    await click("更新内容");
    await click("确认覆盖");
    assert.equal(
      (await state()).items.find((i) => i.id === sample.items[0].id).update,
      undefined,
    );
    success(
      "agent cannot read private data, untrusted review, versioned update and restore",
    );
    const t = await call("grant", {
      name: "trusted",
      read: false,
      trusted: true,
      update: true,
    });
    const articles = Array.from({ length: 100 }, (_, i) => ({
      id: "long-feed-" + i,
      title: "信息流条目 " + i,
      kind: "event",
      summary: "第 " + i + " 条",
      source: "fixture",
      date: "2026-10-01",
      topics: ["滚动测试"],
      links: [],
      body: "测试正文",
    }));
    await send({ version: 1, items: articles }, t);
    await nav("discover");
    await click("滚动测试");
    await p
      .locator("main")
      .evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
    await p.locator(".story").nth(40).waitFor();
    await click("信息流条目 40");
    await click("返回");
    await p.locator(".story").nth(39).waitFor();
    assert(await p.locator("main").evaluate((el) => el.scrollTop > 1000));
    success(
      "trusted auto-ingest, infinite scroll and history return to position",
    );
    await click("管理 信息流条目 40");
    await click("隐藏这条");
    assert.equal(await button("信息流条目 40").count(), 0);
    await nav("settings");
    await click("恢复隐藏的 1 条内容");
    await nav("discover");
    await click("滚动测试");
    await p
      .locator("main")
      .evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
    await p.locator(".story").nth(40).waitFor();
    await button("信息流条目 40").waitFor();
    success("feed item hide and restore");
    await nav("topics");
    await p.locator(".topic").filter({ hasText: "中国古代史" }).first().click();
    await shot("beta-timeline");
    await p.locator(".point").filter({ hasText: "进入唐朝" }).click();
    assert.equal(await p.locator(".timeline").count(), 1);
    const previous = received.length;
    await click("收录");
    await click("确认收录");
    await p.locator("dialog").waitFor({ state: "detached" });
    assert.equal(received.length, previous);
    assert((await state()).library.kept.includes("iw-tang"));
    assert.equal(await p.locator(".timeline").count(), 1);
    await p.locator(".point").filter({ hasText: "安史之乱" }).click();
    await p.locator(".prose h1").filter({ hasText: "安史之乱" }).waitFor();
    await p
      .locator(".crumbs button")
      .filter({ hasText: "中国古代史" })
      .first()
      .click();
    await p.locator(".point").filter({ hasText: "进入唐朝" }).waitFor();
    success("one visible timeline, nested navigation and breadcrumbs");
    await p.reload();
    await click("AI 对话");
    await click("对话历史");
    await log.locator(".openChat").first().click();
    assert.equal(await log.locator(".assistant").count(), 2);
    await click("收起提问");
    assert.deepEqual(errors, []);
    fs.writeFileSync(
      "artifacts/beta-results.json",
      JSON.stringify(results, null, 2),
    );
  } catch (e) {
    await shot("beta-failure");
    console.log((await p.locator("body").innerText()).slice(-450));
    throw e;
  } finally {
    await app.close();
    server.closeAllConnections();
    server.close();
  }
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
