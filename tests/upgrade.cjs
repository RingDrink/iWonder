const { DatabaseSync } = require("node:sqlite");
const { launch } = require("./launch.cjs");
const assert = require("node:assert/strict");
const path = require("node:path"),
  fs = require("node:fs"),
  os = require("node:os");
const seed = require("../desktop/seed.json");
async function test() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "iw-old-library-"));
  const db = new DatabaseSync(path.join(profile, "reader.sqlite"));
  db.exec(
    "CREATE TABLE kv(k TEXT PRIMARY KEY,v TEXT NOT NULL); CREATE TABLE entry(id TEXT PRIMARY KEY, owner TEXT NOT NULL, data TEXT NOT NULL, seq INTEGER NOT NULL)",
  );
  const insert = db.prepare("INSERT INTO entry VALUES(?,?,?,?)");
  for (const sample of seed.items.filter((i) => !i.id.startsWith("iw-"))) {
    const { aliases, ...x } = sample;
    if (x.id === "gravity") x.body = "保留以前修改过的正文";
    insert.run(
      x.id,
      x.id === "gravity" ? "user" : "seed",
      JSON.stringify(x),
      0,
    );
  }
  insert.run(
    "md-private",
    "user",
    JSON.stringify({
      ...seed.items[0],
      id: "md-private",
      source: "Markdown 导入",
      body: "独立样本",
    }),
    123,
  );
  const library = {
    saved: ["gravity"],
    history: ["m87"],
    notes: [{ id: "n", text: "升级前的笔记", time: 42, ref: "m87" }],
    inbox: [],
    theme: "night",
    size: 20,
    marks: true,
    feeds: [],
    interests: ["物理学"],
  };
  db.prepare("INSERT INTO kv VALUES (?,?)").run(
    "library",
    JSON.stringify(library),
  );
  db.close();
  for (let i = 0; i < 2; i++) {
    const { app, page, errors } = await launch(profile, process.argv[2]);
    try {
      await page.locator(".dark .lead").waitFor();
      const state = await page.evaluate(() => window.iw.call("state"));
      assert.deepEqual(state.library, library);
      assert.equal(state.items.length, seed.items.length + 1);
      assert.equal(
        state.items.find((x) => x.id === "gravity").body,
        "保留以前修改过的正文",
      );
      assert(
        state.items.find((x) => x.id === "inflation").aliases.includes("通胀"),
      );
      await page.locator("nav .library").click();
      await page.getByRole("button", { name: "笔记", exact: true }).click();
      await page.getByText("升级前的笔记", { exact: true }).waitFor();
      assert.deepEqual(errors, []);
    } finally {
      await app.close();
    }
  }
  const read = new DatabaseSync(path.join(profile, "reader.sqlite"), {
    readOnly: true,
  });
  assert.equal(
    read.prepare("SELECT owner FROM entry WHERE id='md-private'").get().owner,
    "private",
  );
  read.close();
  console.log(
    "PASS old SQLite profile migrated twice, original article, personal note, saved, privacy, settings, multilingual aliases and new content",
  );
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
