const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { chatgpt } = require("../desktop/chatgpt.cjs");

test(
  "only an unsupported login flag prompts a CLI update",
  {
    skip: process.platform === "win32",
  },
  async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "iw-cli-"));
    const previous = process.env.PATH;
    t.after(() => {
      process.env.PATH = previous;
      fs.rmSync(dir, { recursive: true, force: true });
    });
    process.env.PATH = dir;
    const run = (flag) => {
      fs.writeFileSync(
        path.join(dir, "codex"),
        `#!/bin/sh
echo "private diagnostic" >&2
printf "error: unexpected argument '--%s' found\\n" "${flag}" >&2
exit 2
`,
        { mode: 0o755 },
      );
      return chatgpt({ mode: "login" });
    };
    await assert.rejects(run("forced-login-method"), (err) => {
      assert.match(err.message, /Codex CLI 版本过旧.*更新.*重试/);
      assert.doesNotMatch(err.message, /private diagnostic/);
      return true;
    });
    await assert.rejects(run("other"), /Codex 已退出/);
  },
);

test("ChatGPT effort is optional, validated and remembered per model", () => {
  const { modelCatalog, selectedEffort } = require("../desktop/chatgpt.cjs");
  const { services } = require("../desktop/services.cjs");
  const catalog = modelCatalog([
    {
      model: "first",
      supportedReasoningEfforts: [
        { reasoningEffort: "low" },
        { reasoningEffort: "high" },
      ],
    },
    { id: "second", supportedReasoningEfforts: [{ reasoningEffort: "low" }] },
    { model: "third" },
  ]);
  assert.deepEqual(catalog.choices, ["first", "second", "third"]);
  assert.deepEqual(catalog.efforts.third, []);
  const db = {
    models: { codex: { model: "first", choices: catalog.choices } },
  };
  const { actions } = services({
    store: {
      get: (k) => db[k],
      set: (k, v) => {
        db[k] = v;
      },
    },
    configs: () => structuredClone(db.models),
  });
  const selected = () => selectedEffort(db.models.codex);
  assert.equal(selected(), undefined);
  Object.assign(db.models.codex, catalog);
  actions.chooseEffort({ model: "first", effort: "high" });
  assert.equal(selected(), "high");
  actions.chooseModel({ id: "codex", model: "second" });
  assert.equal(selected(), undefined);
  assert.throws(() =>
    actions.chooseEffort({ model: "second", effort: "high" }),
  );
  assert.throws(() => actions.chooseEffort({ model: "first", effort: "low" }));
  actions.chooseModel({ id: "codex", model: "first" });
  assert.equal(selected(), "high");
  db.models.codex.efforts.first = ["low"];
  assert.equal(selected(), undefined);
  actions.chooseEffort({ model: "first", effort: "" });
  assert.equal(selected(), undefined);
});

test(
  "Mac GUI launches a CLI wrapper with the same Homebrew search path",
  { skip: process.platform !== "darwin" },
  async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "iw-gui-"));
    const prev = process.env.PATH;
    t.after(() => {
      process.env.PATH = prev;
      fs.rmSync(dir, { recursive: true, force: true });
    });
    process.env.PATH = dir + ":/usr/bin:/bin";
    fs.writeFileSync(
      path.join(dir, "codex"),
      '#!/bin/sh\nprintf "%s" "$PATH" > "$0.path"\nexit 2\n',
      { mode: 0o755 },
    );
    await assert.rejects(chatgpt({ mode: "status" }), /Codex 已退出/);
    const childPath = fs
      .readFileSync(path.join(dir, "codex.path"), "utf8")
      .split(":");
    for (const bin of ["/usr/local/bin", "/opt/homebrew/bin"])
      assert(childPath.includes(bin));
  },
);
