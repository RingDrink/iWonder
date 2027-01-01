const { launch } = require("./launch.cjs");
const assert = require("node:assert/strict");
async function main() {
  if (process.env.IW_CHATGPT_TEST !== "1")
    throw Error(
      "Set IW_CHATGPT_TEST=1 to use your existing subscription for a public sample",
    );
  const {
    app,
    page: p,
    errors,
    shot,
  } = await launch(undefined, process.argv[2]);
  const button = (name) => p.getByRole("button", { name, exact: true }).first();
  const click = (name) => button(name).click();
  try {
    await click("AI 对话");
    await p.evaluate(() => {
      window.parts = 0;
      window.iw.delta(() => window.parts++);
    });
    await click("连接 ChatGPT");
    await p.locator(".chat select").waitFor({ timeout: 30000 });
    const content =
      "用中文两句话，举例说明为什么通胀会影响实际利率。请勿使用工具。";
    await p.locator(".chat textarea").fill(content);
    await click("发送");
    await button("存为笔记").waitFor({ timeout: 160000 });
    const text = await p.locator(".assistant").innerText();
    assert.match(text, /利率/);
    console.log(
      "ChatGPT OK, reply length",
      text.length,
      "deltas",
      await p.evaluate(() => window.parts),
    );
    await shot("beta-chatgpt");
    await click("收录对话");
    await click("确认收录");
    await p.locator(".prose .original").waitFor({ timeout: 160000 });
    assert((await p.locator(".originalText").textContent()).includes(content));
    const entry = await p.evaluate(async () =>
      (await window.iw.call("state")).items.find(
        (x) => x.kind === "article" && x.source === "AI · 对话记录",
      ),
    );
    assert(entry?.original?.includes(content));
    assert(
      entry.body.length < entry.original.length,
      "short summary expanded the conversation",
    );
    assert.equal(await p.locator(".prose .abstract").count(), 0);
    console.log(
      "Collected body / retained original",
      entry.body.length,
      entry.original.length,
    );
    await shot("beta-chatgpt-article");
    console.log(
      "ChatGPT summary OK",
      await p.locator(".prose h1").textContent(),
    );
    assert.deepEqual(errors, []);
  } catch (e) {
    await shot("beta-chatgpt-error");
    console.error((await p.locator("body").innerText()).slice(-450));
    throw e;
  } finally {
    await app.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
