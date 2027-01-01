const { launch } = require("./launch.cjs");
const { openStore } = require("../desktop/core.cjs");
const seed = require("../desktop/seed.json");
const fs = require("node:fs"),
  path = require("node:path");
const assert = require("node:assert/strict");
const elapsed = (t) => Math.round(performance.now() - t);
async function run() {
  const dir = fs.mkdtempSync(
    path.join(require("node:os").tmpdir(), "iw-load-"),
  );
  const db = openStore(path.join(dir, "reader.sqlite"), seed);
  const stats = {};
  let start = performance.now();
  for (let j = 0; j < 20; j++) {
    const items = Array.from({ length: 500 }, (_, i) => ({
      id: "concept-" + (j * 500 + i),
      title: "载荷样例" + (j * 500 + i),
      kind: "concept",
      topics: ["专题样例" + j],
      links: i > 0 ? ["concept-" + (j * 500 + i - 1)] : [],
      summary: "批量样例",
      body: "仅用于压力测试。".repeat(40),
    }));
    db.put({ version: 1, items });
  }
  stats.writeMs = elapsed(start);
  start = performance.now();
  stats.total = db.rows().length;
  stats.readMs = elapsed(start);
  db.close();
  start = performance.now();
  const { app, page: p, errors } = await launch(dir, process.argv[2]);
  try {
    await p.locator(".lead h2").waitFor();
    stats.launchMs = elapsed(start);
    await p.keyboard.press("Control+k");
    await p.locator("input[type=search]").waitFor();
    start = performance.now();
    await p.locator("input[type=search]").fill("载荷样例9999");
    await p
      .locator(".story h3 button")
      .getByText("载荷样例9999", { exact: true })
      .or(p.locator(".story h3 button").filter({ hasText: "载荷样例9999" }))
      .first()
      .waitFor();
    stats.searchMs = elapsed(start);
    await p.locator(".story h3 button").first().click();
    await p.locator(".prose").waitFor();
    await p.locator("nav .topics").click();
    await p.locator(".topic").filter({ hasText: "专题样例19" }).waitFor();
    start = performance.now();
    await p.locator(".topic").filter({ hasText: "专题样例19" }).click();
    await p.locator(".branch").last().waitFor();
    assert.equal(await p.locator(".branch").count(), 500);
    stats.topicMs = elapsed(start);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify(stats));
    fs.mkdirSync("artifacts", { recursive: true });
    fs.writeFileSync("artifacts/scale.json", JSON.stringify(stats, null, 2));
  } finally {
    await app.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
