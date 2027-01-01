const { launch } = require("./launch.cjs");
const assert = require("node:assert/strict");
const base = {
  kind: "topic",
  body: "用于验收长时间线",
  summary: "相互重叠的两条历史线",
  links: [],
};
const points = Array.from({ length: 2000 }, (_, i) => ({
  when: "约公元前 " + (2001 - i) + " 年",
  end: "公元 5 世纪",
  label: "事件标记 #" + (i + 1),
  detail: i === 1999 ? "末尾的入口" : "第 " + (i + 1) + " 段",
  topic: "子线专题",
}));
const packet = {
  version: 1,
  items: [
    {
      ...base,
      id: "history-long",
      title: "长线专题",
      topics: ["长线专题"],
      blocks: [
        { type: "timeline", title: "主线", points },
        {
          type: "timeline",
          title: "另一条时间线",
          points: [
            { when: "20 世纪", label: "短线入口", target: "history-sub" },
          ],
        },
      ],
    },
    {
      ...base,
      id: "history-sub",
      title: "子线专题",
      topics: ["子线专题"],
      blocks: [
        {
          type: "timeline",
          title: "子线",
          points: [{ when: "约 2019 年", label: "阅读事件", target: "m87" }],
        },
      ],
    },
  ],
};
async function main() {
  const {
    app,
    page: p,
    errors,
    shot,
    resize,
  } = await launch(undefined, process.argv[2]);
  const call = (n, v) => p.evaluate(([n, v]) => window.iw.call(n, v), [n, v]);
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const scrollTop = () =>
    p.locator("main").evaluate((el) => Math.round(el.scrollTop));
  try {
    const token = await call("grant", {
      name: "Timeline tests",
      read: false,
      trusted: true,
      update: false,
    });
    const { agent } = await call("state");
    const response = await fetch(agent.url, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(packet),
    });
    assert.equal(response.status, 200);
    await p.locator("nav .topics").click();
    await p.getByPlaceholder("搜索专题、概念或事件").fill("事件标记 #2000");
    assert.equal(await p.locator(".topic").count(), 1);
    assert.match(
      await p.locator(".topic").innerText(),
      /2 条时间线 · 2001 个节点/,
    );
    await p.locator(".topic").filter({ hasText: "长线专题" }).click();
    await p.locator(".point").filter({ hasText: "#2000" }).waitFor();
    assert.equal(await p.locator(".point").count(), 1);
    await click("查看全部");
    await p.locator(".timeline").filter({ hasText: "2000 个节点" }).waitFor();
    assert.equal(await p.locator(".timeline").count(), 1);
    assert.equal(await p.locator(".point").count(), 35);
    await p.getByRole("button", { name: /继续到/ }).click();
    await p.locator(".point").nth(60).scrollIntoViewIfNeeded();
    const before = await scrollTop();
    assert(before > 500);
    await p.locator(".point").nth(60).click();
    await p.locator(".timeline").filter({ hasText: "阅读事件" }).waitFor();
    assert.equal(await p.locator(".timeline").count(), 1);
    await p.locator(".crumbs button").filter({ hasText: "长线专题" }).click();
    await p.locator(".point").nth(60).waitFor();
    assert(Math.abs((await scrollTop()) - before) < 4);
    await p.locator(".timeline input").fill("末尾的入口");
    assert.equal(await p.locator(".point").count(), 1);
    await p.locator(".point").filter({ hasText: "#2000" }).click();
    await p.locator(".point").filter({ hasText: "阅读事件" }).click();
    await p.locator(".prose h1").filter({ hasText: "黑洞" }).waitFor();
    await p.locator(".crumbs button").filter({ hasText: "长线专题" }).click();
    assert.equal(await p.locator(".timeline input").inputValue(), "末尾的入口");
    await resize(390, 840);
    await click("2. 另一条时间线");
    await p.locator(".point").filter({ hasText: "短线入口" }).click();
    await p.locator(".timeline").filter({ hasText: "阅读事件" }).waitFor();
    await click("后退");
    await p.locator(".point").filter({ hasText: "短线入口" }).waitFor();
    assert.equal(await p.locator(".timeline").count(), 1);
    await click("1. 主线");
    assert.equal(await p.locator(".timeline input").inputValue(), "末尾的入口");
    const dates = await p
      .locator(".point.longDate")
      .evaluate((el) => [
        el.querySelector("time").getBoundingClientRect().bottom,
        el.querySelector("span").getBoundingClientRect().top,
      ]);
    assert(dates[0] <= dates[1]);
    await shot("timeline-depth");
    assert.equal(
      await p.locator("main").evaluate((el) => el.scrollWidth - el.clientWidth),
      0,
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS 2000 timeline points, overlap, pre-CE labels, pagination, saved scroll, filtered jump, 3 levels and second axis at 390 px",
    );
  } catch (e) {
    await shot("timeline-failure");
    throw e;
  } finally {
    await app.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
