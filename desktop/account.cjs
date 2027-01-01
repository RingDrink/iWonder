const { makeSync } = require("./replica.cjs");
function account({ store, safeStorage, refresh, notify, flushVault }) {
  let issue = "";
  function check() {
    if (!safeStorage.isEncryptionAvailable())
      throw Error("系统密钥存储不可用，无法连接云端");
  }
  const adapter = {
    config() {
      const value = store.get("cloud");
      if (!value) return null;
      check();
      return JSON.parse(
        safeStorage.decryptString(Buffer.from(value, "base64")),
      );
    },
    setConfig(value) {
      if (value) check();
      store.set(
        "cloud",
        value
          ? safeStorage.encryptString(JSON.stringify(value)).toString("base64")
          : null,
      );
    },
    base: () => store.get("syncBase"),
    setBase: (v) => store.set("syncBase", v),
    snapshot: () => store.syncSnapshot(),
    apply: (v) => store.applySync(v),
  };
  const cloud = makeSync(adapter);
  function info() {
    try {
      const status = cloud.info();
      return status ? { ...status, issue: status.issue || issue } : null;
    } catch {
      return { issue: "无法读取同步凭据，请断开并重新配对。", grants: [] };
    }
  }
  async function sync() {
    let r;
    try {
      r = await cloud.sync();
    } catch (e) {
      if (!e.message.includes("正在同步")) issue = e.message;
      throw e;
    }
    issue = r.errors[0] || "";
    if (r.changed) flushVault();
    return r;
  }
  const actions = {
    pair: async (arg) => {
      check();
      const result = await cloud.provision(arg);
      issue = "";
      return result;
    },
    sync,
    unpair: () => cloud.disconnect(),
    autoSync: (v) => cloud.toggle(v),
    remoteGrant: (arg) => cloud.grant(arg),
    remoteStatus: () => cloud.status(),
    remoteRevoke: (id) => cloud.revoke(id),
  };
  async function background() {
    if (!info()?.auto) return;
    try {
      const r = await sync();
      if (r.changed || r.conflicts || r.errors.length)
        refresh(
          r.conflicts
            ? "同步发生冲突，已保留编辑内容"
            : r.errors[0] || "已同步其他设备的内容",
        );
    } catch (e) {
      if (e.status === 401) refresh("设备授权已失效，请在同步设置中重新配对");
    }
  }
  return { info, actions, background, isSyncing: cloud.isSyncing };
}
module.exports = { account };
