// Check the two JavaScript contracts offline. These doubles do not run Swift or Java.
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
if (fs.existsSync("artifacts/pwb"))
  process.env.PLAYWRIGHT_BROWSERS_PATH = path.resolve("artifacts/pwb");
const pw = require("playwright");
const origin = "https://appassets.androidplatform.net/";
async function check(engine) {
  const android = engine === "chromium";
  const browser = await pw[engine].launch(
    android ? { channel: process.env.IW_BROWSER || "chrome" } : {},
  );
  const p = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(7000);
  const tap = (name) =>
    p.getByRole("button", { name, exact: true }).first().tap();
  const nav = (name) => p.locator("nav ." + name).tap();
  await p.route("**/*", async (route) => {
    const url = route.request().url();
    if (url.startsWith("file:")) return route.continue();
    if (url.startsWith(origin)) {
      const rel = url.slice(origin.length);
      if (/^(assets\/)?[a-zA-Z0-9_.-]+$/.test(rel) && !rel.includes("..")) {
        const name = path.resolve("release/mobile", rel);
        if (fs.existsSync(name)) return route.fulfill({ path: name });
      }
    }
    errors.push("unexpected browser network request");
    return route.abort();
  });
  await p.addInitScript((android) => {
    window.events = [];
    function receive(m) {
      window.events.push(m);
      if (m.method === "ready") return;
      let result = "ok";
      if (m.method === "fetch") {
        if (m.url === "https://example.org/test.rss") {
          result =
            '<rss version="2.0"><channel><title>阅读测试</title><item><title>示例订阅标题</title><description>一次公开的移动端测试。</description><link>https://example.org/first</link><pubDate>Fri, 01 Jan 2027 08:00:00 GMT</pubDate></item></channel></rss>';
        } else if (m.url === "https://example.org/v1/models") {
          result = JSON.stringify({ data: [{ id: "test-model" }] });
        } else if (m.url === "https://example.org/v1/chat/completions") {
          const request = JSON.parse(m.body);
          const content = request.messages[0].content.includes("二级摘要")
            ? JSON.stringify({
                title: "收录示例",
                summary: "只看重点",
                body: "移动端回答。",
                concepts: [],
              })
            : "移动端回答。";
          result = JSON.stringify({ choices: [{ message: { content } }] });
        } else throw Error("unexpected request");
      }
      setTimeout(() => window.iWonderReceive(m.id, 200, result), 8);
    }
    if (android)
      window.IWAndroid = {
        ready: () => receive({ method: "ready" }),
        systemDark: () => !!window.testNight,
        post: (json) => receive(JSON.parse(json)),
      };
    else window.webkit = { messageHandlers: { iw: { postMessage: receive } } };
  }, android);
  try {
    await p.goto(
      android
        ? origin + "index.html"
        : pathToFileURL(path.resolve("mobile/ios/web/index.html")).href,
    );
    await p.locator(".lead").waitFor();
    await p.waitForFunction(() =>
      window.events.some((m) => m.method === "ready"),
    );
    const waitForTheme = (dark, automatic) =>
      p.waitForFunction(
        ([night, auto]) => {
          const last = window.events
            .filter((m) => m.method === "appearance")
            .at(-1);
          return (
            last?.dark === night &&
            last.automatic === auto &&
            document.querySelector("meta[name='theme-color']")?.content ===
              (night ? "#1e1e1e" : "#ffffff")
          );
        },
        [dark, automatic],
      );
    await waitForTheme(false, true);
    if (android) {
      await p.evaluate(() => {
        window.testNight = true;
        window.dispatchEvent(new Event("iwonder-system-theme"));
      });
      await waitForTheme(true, true);
    }
    await nav("settings");
    await tap("深色");
    await waitForTheme(true, false);
    await tap("浅色");
    await waitForTheme(false, false);
    await nav("discover");
    await p.evaluate(() => window.iWonderShare("公开测试材料"));
    await p.getByText("公开测试材料", { exact: true }).waitFor();
    if (android) assert(await p.evaluate(() => window.iWonderBack()));
    else await nav("discover");
    await p.locator(".lead").waitFor();
    await tap("订阅源");
    await p
      .getByLabel("订阅地址", { exact: true })
      .fill("https://example.org/test.rss");
    await tap("添加");
    await tap("填充发现页");
    await p
      .locator(".lead h2 button")
      .filter({ hasText: "示例订阅标题" })
      .tap();
    await p.locator(".prose .source").tap();
    await tap("AI 对话");
    await tap("配置 AI 服务");
    await p
      .locator(".setting")
      .filter({ hasText: "自定义兼容服务" })
      .getByRole("button", { name: "配置", exact: true })
      .tap();
    await p
      .getByLabel("服务地址", { exact: true })
      .fill("https://example.org/v1");
    await p.getByLabel("模型 ID", { exact: true }).fill("test-model");
    await p.locator("form input[type=password]").fill("session-only-sample");
    await tap("保存并使用");
    await tap("检查连接与模型列表");
    await p.getByLabel("可用模型", { exact: true }).waitFor();
    await nav("discover");
    await p
      .locator(".lead h2 button")
      .filter({ hasText: "示例订阅标题" })
      .tap();
    await tap("提问");
    await p.locator(".contextTokens button").waitFor();
    await p.locator(".chat textarea").fill("请概括一下");
    await tap("发送");
    await p.locator(".assistant").filter({ hasText: "移动端回答" }).waitFor();
    await tap("收录对话");
    await tap("确认收录");
    await p.locator(".prose h1").filter({ hasText: "收录示例" }).waitFor();
    assert(
      (await p.locator(".originalText").textContent()).includes("请概括一下"),
    );
    await nav("library");
    await tap("生词本");
    await p.getByRole("searchbox").fill("interest");
    await p.getByRole("button", { name: /查本地词典/ }).tap();
    await tap("发音");
    await tap("关闭");
    await nav("settings");
    await tap("数据");
    await tap("完整备份");
    await p.waitForFunction(() =>
      window.events.some((m) => m.method === "export"),
    );
    const events = await p.evaluate(() => window.events);
    const backup = events.find((m) => m.method === "export");
    assert(!backup.text.includes("session-only-sample"));
    assert.equal(JSON.parse(backup.text).library.chats.length, 1);
    assert(events.some((m) => m.method === "speak" && m.text === "interest"));
    assert(
      events.some(
        (m) => m.method === "open" && m.url === "https://example.org/first",
      ),
    );
    const first = events.find((m) => m.method === "fetch" && m.verb === "POST");
    assert.equal(first.headers.Authorization, "Bearer session-only-sample");
    assert.equal(JSON.parse(first.body).stream, false);
    assert(first.body.includes("示例订阅标题"));
    await p.reload();
    await tap("AI 对话");
    await p.getByText("配置 AI 服务").first().waitFor();
    assert.deepEqual(errors, []);
    console.log(
      "PASS " +
        engine +
        " simulated native bridge: theme, share, back, RSS, link, models, chat, collection, TTS, export and session-only key",
    );
  } catch (e) {
    await p.screenshot({ path: "artifacts/bridge-" + engine + ".png" });
    console.error((await p.locator("body").innerText()).slice(-500), errors);
    throw e;
  } finally {
    await browser.close();
  }
}
(async () => {
  await check("chromium");
  if (fs.existsSync(pw.webkit.executablePath())) await check("webkit");
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
