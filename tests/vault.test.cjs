const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const { openStore } = require("../desktop/core.cjs"),
  { createVault } = require("../desktop/vault.cjs");
function setup(t) {
  const root = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), "iw-vault-")),
    ),
    store = openStore(":memory:", require("../desktop/seed.json")),
    vault = createVault(store);
  t.after(() => {
    store.close();
    if (
      path.dirname(root) === fs.realpathSync(os.tmpdir()) &&
      path.basename(root).startsWith("iw-vault-")
    )
      fs.rmSync(root, { recursive: true, force: true });
  });
  const file = (p) => path.join(root, p);
  const put = (p, s) => fs.writeFileSync(file(p), s);
  const get = (p) => fs.readFileSync(file(p), "utf8");
  return { vault, store, file, get, put, root };
}
test("Vault preview, read only, aliases, links, move and rescan, no agent exposure", (t) => {
  const { root, vault, store, get, put, file } = setup(t);
  const orig = "---\naliases: [交易, trade]\ncustom: 4\n---\n# 内容\n新风险";
  put("A.md", orig);
  put("B.md", "参见 [[trade|这里]]");
  put("C.md", "---\nfoo: [\n---\nerror");
  put(".dot.md", "私有");
  put("image.png", "");
  assert.equal(vault.inspect(root, false).count, 2);
  assert.equal(
    store.rows().some((x) => x.title === "A"),
    false,
  );
  assert.equal(vault.mount().errors.length, 1);
  const a = store.rows().find((x) => x.title === "A");
  assert.deepEqual(store.rows().find((x) => x.title === "B").refs, [a.id]);
  assert.equal(
    store.publicRows().some((x) => x.id === a.id),
    false,
  );
  assert.equal(vault.writeAll(), 0);
  assert.equal(get("A.md"), orig);
  fs.renameSync(file("A.md"), file("A1.md"));
  vault.scan();
  assert.equal(vault.file(a.id), file("A1.md"));
  put("A1.md", orig + "\nchanged");
  vault.scan();
  assert.equal(
    store
      .rows()
      .find((x) => x.id === a.id)
      .body.endsWith("changed"),
    true,
  );
  assert.equal(vault.file("image.png"), file("image.png"));
  assert.throws(() => vault.file("../no"));
});
test("Vault publishes only requested files, preserves metadata, does not clobber external changes", (t) => {
  const { root, vault, store, get, put, file } = setup(t);
  put("My.md", "不可覆盖");
  vault.inspect(root, true);
  vault.mount();
  const note = { id: "n1", text: "first", time: 1 };
  const edit = (text) =>
    store.save({ ...store.get("library"), notes: [{ ...note, text }] });
  edit("original");
  assert.equal(vault.writeAll(), 1);
  const p = vault.info().paths.n1;
  assert.match(p, /^iWonder\//);
  put(
    p,
    get(p)
      .replace("\noriginal\n", "\nexternal\n")
      .replace("type: note", "type: note\ncustom: 42"),
  );
  vault.scan();
  assert.equal(store.get("library").notes[0].text, "external");
  edit("revision");
  vault.writeAll();
  assert.match(get(p), /custom: 42/);
  assert.match(get(p), /revision/);
  put(p, get(p).replace("revision", "outside"));
  edit("inside");
  assert.throws(() => vault.writeAll(), /外部文件/);
  assert.match(vault.scan().errors[0], /两端/);
  assert.equal(store.get("library").notes[0].text, "inside");
  assert.match(get(p), /outside/);
  assert.equal(get("My.md"), "不可覆盖");
  assert.equal(fs.existsSync(file(".obsidian")), false);
  const other = vault.resolve("n1");
  vault.writeAll();
  assert.equal(
    store.get("library").notes.find((n) => n.id === "n1").text,
    "outside",
  );
  assert.equal(
    store.get("library").notes.find((n) => n.id === other).text,
    "inside",
  );
  assert.equal(vault.info().conflicts.length, 0);
});
test("Vault never interprets arbitrary user metadata as write permissions", (t) => {
  const { root, vault, store, get, put, file } = setup(t);
  const orig = "---\niwonder_id: duplicate\ntype: note\n---\npre-existing";
  fs.mkdirSync(file("iWonder"));
  put("iWonder/not-ours.md", orig);
  store.save({
    ...store.get("library"),
    notes: [{ id: "duplicate", text: "changed", time: 1 }],
  });
  vault.inspect(root, true);
  vault.mount();
  vault.writeAll();
  assert.equal(get("iWonder/not-ours.md"), orig);
});

test("Off-thread vault preview, snapshot, idempotent reconnect and editable original", async (t) => {
  const { root, vault, store, get, put, file } = setup(t);
  await vault.inspectAsync(root, true);
  vault.mount();
  const entries = [
    {
      kind: "article",
      id: "keep-story",
      title: "可读: 案例",
      summary: "概要",
      body: "正文",
      links: ["keep-term"],
      original: "第一段\n\n> 后续输入",
      topics: ["主题"],
    },
    {
      kind: "concept",
      id: "keep-term",
      body: "解释",
      summary: "概念",
      title: "新术语",
      topics: ["主题"],
    },
  ];
  store.put({ version: 1, items: entries }, "private");
  store.save({ ...store.get("library"), kept: entries.map((x) => x.id) });
  assert.equal(vault.writeAll(), 2);
  const p = vault.info().paths["keep-story"];
  assert(p.includes("可读"));
  assert.match(get(p), /\[\[iWonder\/concept-新术语-keep-term\]\]/);
  assert.match(get(p), /\[!quote\]- 原文/);
  vault.detach();
  await vault.inspectAsync(root, true);
  vault.mount();
  assert.equal(vault.writeAll(), 0);
  assert.equal(store.rows().filter((x) => x.title === "可读: 案例").length, 1);
  put(p, get(p).replace("\n正文\n", "\n编辑后的正文\n"));
  await vault.scanAsync();
  const changed = store.rows().find((x) => x.id === "keep-story");
  assert.equal(changed.body, "编辑后的正文");
  assert.equal(changed.original, entries[0].original);
  fs.renameSync(file(p), file("iWonder/other.md"));
  await vault.scanAsync();
  assert.equal(vault.info().paths["keep-story"], "iWonder/other.md");
  fs.unlinkSync(file("iWonder/other.md"));
  await vault.scanAsync();
  assert.equal(vault.info().paths["keep-story"], undefined);
  assert(store.rows().some((x) => x.id === "keep-story"));
});

test("indexed images resolve locally, disallow URLs, missing references and non-images", async (t) => {
  const { root, vault, store, put, file } = setup(t);
  fs.mkdirSync(file("img"));
  put("A.md", "![[photo.webp]]");
  put("img/photo.webp", fs.readFileSync("public/rates.webp"));
  put("img/not-a-photo.png", "<svg/>");
  vault.inspect(root, false);
  vault.mount();
  const id = store.rows().find((x) => x.title === "A").id;
  assert(
    (await vault.attachment({ id, src: "photo.webp" })).startsWith(
      "data:image/webp;base64,",
    ),
  );
  for (const src of [
    "https://example.com/img/photo.webp",
    "img/not-a-photo.png",
    "../../photo.webp",
    "..%2Foutside.jpg",
    "file:///etc/photo.webp",
  ]) {
    assert.equal(await vault.attachment({ id, src }), null);
  }
  vault.detach();
  assert.equal(await vault.attachment({ id, src: "photo.webp" }), null);
});
