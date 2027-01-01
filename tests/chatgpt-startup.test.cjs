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
      assert.match(err.message, /Codex CLI 版本过旧.*更新.*连接 ChatGPT/);
      assert.doesNotMatch(err.message, /private diagnostic/);
      return true;
    });
    await assert.rejects(run("other"), /Codex 已退出/);
  },
);
