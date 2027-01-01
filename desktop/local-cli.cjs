const fs = require("node:fs");
const path = require("node:path");
const { randomBytes } = require("node:crypto");

// A Mac account may opt in to one inbox-only command. Never put the bearer
// in the executable, shell history, command line or exported reader data.
function localCli(home, profile, client) {
  const bin = path.join(home, ".local", "bin", "iwonder");
  const session = path.join(profile, "cli-session.json");
  const marker = "#!/bin/sh\n# iWonder local publisher v1\n";
  function managed() {
    try {
      return (
        fs.lstatSync(bin).isFile() &&
        fs.readFileSync(bin, "utf8").startsWith(marker)
      );
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
      return false;
    }
  }
  function start(port) {
    fs.mkdirSync(path.dirname(bin), { recursive: true, mode: 0o700 });
    const quote = (s) => "'" + s.replaceAll("'", "'\\''") + "'";
    const script =
      marker +
      'export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"\n' +
      "exec node " +
      quote(client) +
      " --local-session " +
      quote(session) +
      ' "$@"\n';
    const key = randomBytes(32).toString("base64url");
    const tmp = session + "." + randomBytes(8).toString("hex");
    try {
      fs.writeFileSync(tmp, JSON.stringify({ port, key }), {
        flag: "wx",
        mode: 0o600,
      });
      if (managed()) {
        const next = bin + "." + randomBytes(8).toString("hex");
        fs.writeFileSync(next, script, { flag: "wx", mode: 0o700 });
        fs.renameSync(next, bin);
      } else {
        fs.writeFileSync(bin, script, { flag: "wx", mode: 0o700 });
      }
      fs.renameSync(tmp, session);
      return key;
    } catch (e) {
      fs.rmSync(tmp, { force: true });
      if (e.code === "EEXIST") throw Error("已有同名 iwonder 命令，未覆盖。");
      throw e;
    }
  }
  function stop(remove = false) {
    fs.rmSync(session, { force: true });
    if (remove && managed()) fs.unlinkSync(bin);
  }
  return { start, stop };
}
module.exports = { localCli };
