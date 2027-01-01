// Manually run against an isolated directory after a real external file has arrived.
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const { launch } = require("./launch.cjs");
const { validate, bundle } = require("../desktop/schema.cjs");
async function main() {
  const root = path.resolve("artifacts/grok-once"),
    file = path.join(root, "public.json");
  if (!fs.existsSync(file))
    throw Error("No live submission. No message is sent by this test.");
  const stat = fs.lstatSync(file);
  assert(
    stat.isFile() && !stat.isSymbolicLink() && stat.size <= 2 * 1024 * 1024,
  );
  assert.equal(
    fs.readdirSync(root).filter((f) => /\.(md|json)$/i.test(f)).length,
    1,
  );
  const row = validate(
    bundle,
    JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "")),
  );
  assert.equal(row.items.length, 1);
  const x = row.items[0];
  assert.equal(x.id, "grok-once-m87");
  assert.equal(x.url, "https://www.eso.org/public/news/eso1907/");
  const {
    app,
    page: p,
    errors,
    shot,
  } = await launch(undefined, process.argv[2]);
  try {
    const call = (n, v) => p.evaluate(([n, v]) => window.iw.call(n, v), [n, v]);
    await app.evaluate(({ dialog }, dir) => {
      dialog.showOpenDialog = async () => ({ filePaths: [dir] });
    }, root);
    await p.locator("nav .settings").click();
    await p.getByRole("button", { name: "Agent", exact: true }).click();
    await p.getByRole("button", { name: "选择目录", exact: true }).click();
    await p.getByLabel(/信任目录并自动收录/).click();
    await p.waitForFunction(async () =>
      (await window.iw.call("state")).items.some(
        (x) => x.id === "grok-once-m87",
      ),
    );
    await p.locator("nav .discover").click();
    await p.locator(".lead h2 button").filter({ hasText: x.title }).click();
    await p.locator(".prose .source").waitFor();
    await shot("once");
    assert.equal((await call("reload")).count, 0);
    assert.equal(
      (await call("state")).items.filter((i) => i.id === x.id).length,
      1,
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS one-off real submission file, validation, trusted intake, source and deduplication",
    );
  } finally {
    await app.close();
  }
}
main().catch((e) => {
  console.error(e.message.slice(0, 150));
  process.exitCode = 1;
});
