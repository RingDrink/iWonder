const { chromium } = require("playwright"),
  fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http"),
  assert = require("node:assert/strict");
function serve() {
  const root = path.resolve("release/mobile");
  const server = http.createServer((req, res) => {
    const pathname = decodeURIComponent(
      new URL(req.url, "http://local").pathname,
    );
    const file = path.resolve(
      root,
      "." + (pathname === "/" ? "/index.html" : pathname),
    );
    if (
      !file.startsWith(root + path.sep) ||
      !fs.existsSync(file) ||
      !fs.statSync(file).isFile()
    ) {
      res.writeHead(404);
      res.end();
      return;
    }
    const mime = {
      ".css": "text/css",
      ".js": "application/javascript",
      ".html": "text/html",
      ".png": "image/png",
      ".webp": "image/webp",
      ".webmanifest": "application/manifest+json",
    };
    res.setHeader("Content-Type", mime[path.extname(file)] || "text/plain");
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) =>
    server.listen(0, "127.0.0.1", () =>
      resolve({
        server,
        url: "http://127.0.0.1:" + server.address().port + "/",
      }),
    ),
  );
}
async function test() {
  const { server, url } = await serve(),
    browser = await chromium.launch({
      channel: process.env.IW_BROWSER || "chrome",
      headless: true,
    });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
    colorScheme: "light",
  });
  const p = await context.newPage(),
    errors = [];
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().tap();
  const nav = (page) => p.locator("nav ." + page).tap();
  const shot = (name) =>
    p.screenshot({ path: "artifacts/mobile-" + name + ".png" });
  p.on("pageerror", (e) => {
    errors.push(e.message);
    console.log(e.message);
  });
  p.on("console", (m) => {
    if (m.type() === "error") console.error(m.text().slice(0, 180));
  });
  p.setDefaultTimeout(6500);
  try {
    await p.goto(
      url + "?share=" + encodeURIComponent("来自系统分享的笔记样例"),
    );
    await p.locator(".lead,.task").first().waitFor();
    await p.evaluate(() => navigator.serviceWorker.ready);
    await nav("inbox");
    await p.getByText("来自系统分享的笔记样例", { exact: true }).waitFor();
    await nav("discover");
    await shot("home");
    await click("AI 对话");
    await p.locator(".chat").waitFor();
    await click("收起提问");
    await click("英语精读");
    await p.locator(".lead h2 button").tap();
    await p.locator(".prose .translated").first().waitFor();
    assert.equal(await p.locator(".prose .translated").count(), 3);
    await click("正文");
    assert.equal(await p.locator(".prose .translated").count(), 0);
    await click("对照");
    await shot("english");
    await p
      .locator(".prose p")
      .filter({ hasText: "A bank pays" })
      .first()
      .evaluate((el) => {
        const text = el.firstChild,
          s = window.getSelection(),
          r = document.createRange(),
          at = text.data.indexOf("interest");
        r.setStart(text, at);
        r.setEnd(text, at + 8);
        s.removeAllRanges();
        s.addRange(r);
      });
    await click("查词");
    await p.locator("dialog .definition").waitFor();
    assert.match(await p.locator(".definition").innerText(), /利息|兴趣/);
    await shot("lookup");
    await p.locator(".definitions summary").tap();
    assert(
      (await p.locator(".definitions").innerText()).includes("borrowing money"),
    );
    await p.locator(".definitions summary").tap();
    await click("加入生词本");
    await click("关闭");
    await nav("topics");
    await shot("directory");
    await click("时间线");
    const cards = p.locator(".topic");
    assert.equal(await cards.count(), 2);
    await p.getByPlaceholder("搜索专题、概念或事件").fill("五代");
    assert.equal(await cards.count(), 1);
    assert.match(await cards.first().innerText(), /时间线 · 6 个节点/);
    await p.locator(".topic").filter({ hasText: "中国古代史" }).first().tap();
    await p.locator(".point").filter({ hasText: "五代" }).waitFor();
    assert.equal(await p.locator(".point").count(), 1);
    await click("查看全部");
    await p.locator(".point").filter({ hasText: "进入唐朝" }).tap();
    await p.locator(".point").filter({ hasText: "安史之乱" }).tap();
    await p.locator(".prose h1").filter({ hasText: "安史之乱" }).waitFor();
    await click("后退");
    await shot("timeline");
    await nav("library");
    await click("随手记");
    await p.locator("dialog textarea").fill("手机上离线编辑的一条笔记");
    // Simulate the reduced viewport with a software keyboard open.
    await p.setViewportSize({ width: 390, height: 480 });
    const finish = await p
      .getByRole("button", { name: "完成", exact: true })
      .boundingBox();
    assert(
      finish && finish.y >= 0 && finish.y + finish.height < 150,
      "Keep the note action above the keyboard",
    );
    await click("完成");
    await p.setViewportSize({ width: 390, height: 844 });
    await context.setOffline(true);
    await p.reload({ waitUntil: "domcontentloaded" });
    await p.locator(".lead").waitFor();
    await nav("library");
    await click("笔记");
    await p
      .locator(".noteLine")
      .filter({ hasText: "手机上离线编辑" })
      .waitFor();
    await click("生词本");
    await p.locator(".noteLine").filter({ hasText: "interest" }).waitFor();
    await p.getByRole("searchbox").fill("inflation");
    await p.getByRole("button", { name: /查本地词典/ }).tap();
    assert.match(
      await p.locator("dialog .definition").innerText(),
      /通货膨胀|通胀/,
    );
    await click("关闭");
    await context.setOffline(false);
    await nav("inbox");
    const input = "# 同步 Markdown 测试\n同一份文稿";
    const expected = require("../desktop/core.cjs").markdown(input, "shared")
      .items[0];
    const chooser = p.waitForEvent("filechooser");
    await click("导入文件");
    await (
      await chooser
    ).setFiles({
      name: "shared.md",
      mimeType: "text/markdown",
      buffer: Buffer.from(input),
    });
    await click("确认收录");
    await p.locator("dialog").waitFor({ state: "hidden" });
    if (
      process.env.IW_CLOUD_TEST === "1" &&
      !process.argv.includes("--headless-only")
    ) {
      const { launch } = require("./launch.cjs");
      const other = await launch(undefined, process.argv[2]);
      try {
        const call = (name, arg) =>
          other.page.evaluate(
            ([name, arg]) => window.iw.call(name, arg),
            [name, arg],
          );
        const code = fs
          .readFileSync("cloud/.dev.vars", "utf8")
          .split("REGISTER_TOKEN=")[1]
          .trim();
        await call("pair", {
          host: "http://127.0.0.1:8947",
          code,
          name: "跨端测试",
        });
        await call("sync");
        await other.page.reload();
        await other.page.locator("nav .settings").click();
        await other.page
          .getByRole("button", { name: "同步", exact: true })
          .click();
        await other.page
          .getByRole("button", { name: "添加设备", exact: true })
          .click();
        const invite = await other.page.locator(".pairQR").screenshot();
        const { data: pixels, info } = await require("sharp")(invite)
          .ensureAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true });
        console.log(
          "QR dimensions",
          info.width,
          info.height,
          "dark pixels",
          pixels.filter((v, k) => k % 4 === 0 && v < 95).length,
          "readable",
          !!require("jsqr")(
            new Uint8ClampedArray(pixels),
            info.width,
            info.height,
          ),
        );
        await nav("settings");
        await click("同步");
        await p.locator("input[type=file]").setInputFiles({
          name: "pair.png",
          mimeType: "image/png",
          buffer: invite,
        });
        await p
          .getByText(/目标服务|没有识别到/)
          .first()
          .waitFor();
        if (await p.getByText(/没有识别到/).count())
          throw Error("QR decode failed");
        await click("连接并同步");
        await p.getByText("立即同步", { exact: true }).waitFor();
        await call("sync");
        const state = await call("state");
        assert(
          state.library.notes.some(
            (n) => n.text === "手机上离线编辑的一条笔记",
          ),
        );
        assert.equal(state.library.words[0].word, "interest");
        const imported = state.items.find((x) => x.id === expected.id);
        assert.equal(imported?.kind, expected.kind);
        assert.equal(imported.body, expected.body);
        await call("save", {
          notes: [
            { id: "desk", time: 42, text: "在电脑接着写" },
            ...state.library.notes,
          ],
        });
        await call("sync");
        await click("立即同步");
        await p.getByText("立即同步", { exact: true }).waitFor();
        await shot("paired");
        await nav("library");
        await click("笔记");
        await p
          .locator(".noteLine")
          .filter({ hasText: "在电脑接着写" })
          .waitFor();
        console.log(
          "PASS Electron and mobile cross-device pairing, words and two-way note edits",
        );
        const remote = await call("remoteGrant", {
          name: "测试供稿者",
          type: "agent",
          trusted: false,
          update: false,
        });
        const packet = require("../examples/bundle.json");
        const submitted = await fetch(remote.url, {
          method: "POST",
          headers: {
            Authorization: "Bearer " + remote.token,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(packet),
        });
        assert.equal(submitted.status, 202);
        await nav("settings");
        await click("同步");
        await click("立即同步");
        await p.getByText("立即同步", { exact: true }).waitFor();
        await nav("inbox");
        const review = p
          .locator(".setting")
          .filter({ hasText: "测试供稿者" })
          .first();
        await review.waitFor();
        assert.match(await review.innerText(), /2 条待审核/);
        assert((await review.innerText()).includes(packet.items[0].title));
        await click("预览供稿");
        await click("确认收录");
        await p.locator("dialog").waitFor({ state: "detached" });
        await nav("settings");
        await click("同步");
        await click("立即同步");
        await p.getByText("立即同步", { exact: true }).waitFor();
        await call("sync");
        const accepted = await call("state");
        assert.equal(accepted.queue.length, 0);
        assert(accepted.items.some((x) => x.id === packet.items[0].id));
        const who = accepted.cloud.grants.find((x) => x.name === "测试供稿者");
        await call("remoteRevoke", who.id);
        const phone = accepted.cloud.grants.find(
          (g) => g.type === "device" && g.id !== accepted.cloud.id,
        );
        assert(phone);
        await call("remoteRevoke", phone.id);
        await click("立即同步");
        await p.getByText(/需要重新配对/).waitFor();
        await p.reload({ waitUntil: "domcontentloaded" });
        await nav("settings");
        await click("同步");
        await click("断开并重新配对");
        await p.getByText("加入空间", { exact: true }).waitFor();
        await nav("library");
        await click("笔记");
        await p
          .locator(".noteLine")
          .filter({ hasText: "手机上离线编辑" })
          .waitFor();
        console.log(
          "PASS revoked phone pauses sync after restart and keeps local notes on disconnect",
        );
        console.log(
          "PASS remote agent, mobile preview with title and count, approval, desktop sync and revocation",
        );
      } finally {
        await other.app.close();
      }
    }
    assert.deepEqual(errors, []);
    console.log(
      "PASS touch, share, bilingual text, lookup, vocabulary, timeline drill and return, notes, offline reload",
    );
  } catch (e) {
    await shot("failed");
    console.error((await p.locator("body").innerText()).slice(0, 530));
    throw e;
  } finally {
    await browser.close();
    server.close();
  }
}
module.exports = { serve };
if (require.main === module)
  test().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
