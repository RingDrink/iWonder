const { launch } = require("./launch.cjs");
const assert = require("node:assert/strict");
async function run() {
  const {
    page: p,
    app,
    resize,
    errors,
  } = await launch(undefined, process.argv[2]);
  const widths = [360, 390, 620, 680, 700, 820, 1024, 1180, 1440];
  const failures = [];
  async function check(label) {
    const problems = await p.evaluate(() =>
      [
        ...document.querySelectorAll(
          "main,.content,nav,.story,.head,.row,.branch,.chat,.topicGrid,.prose,.lead,.composer,.tools,.setting",
        ),
      ]
        .filter((el) => el.clientWidth && el.scrollWidth > el.clientWidth + 2)
        .map((el) => [el.className, el.clientWidth, el.scrollWidth]),
    );
    if (problems.length) failures.push({ label, problems });
  }
  try {
    await p.locator(".lead").waitFor();
    for (const w of widths) {
      await resize(w, 780);
      await p.locator("nav .discover").click();
      await check(w + " discover");
      await p.locator(".lead h2 button").click();
      await check(w + " reader");
      await p.locator(".tools .soft").click();
      await check(w + " chat");
      await p.keyboard.press("Escape");
      await p.locator("nav .topics").click();
      await p.locator(".topic").filter({ hasText: "经济学" }).click();
      await check(w + " map");
      for (const k of ["library", "inbox", "settings"]) {
        await p.locator("nav ." + k).click();
        await check(w + " " + k);
      }
      await p.getByText("AI 服务", { exact: true }).click();
      await check(w + " models");
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(failures, []);
    console.log("PASS 9 widths x 8 screens");
  } finally {
    await app.close();
  }
}
run().catch((e) => {
  console.error(JSON.stringify(e.actual || e));
  process.exitCode = 1;
});
