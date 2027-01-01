import React, { useState } from "react";
import { useApp, Segments, Modal, Icon } from "./shared";
import { mobile } from "./portable";
import { Copy, RefreshCw, ShieldCheck } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import jsQR from "jsqr";
import pairing from "../desktop/pairing.cjs";
export function Cloud() {
  const { state, invoke, refresh, change, notice } = useApp();
  const c = state.cloud;
  const [name, setName] = useState(
    mobile ? "我的手机" : state.platform === "darwin" ? "我的 Mac" : "我的电脑",
  );
  const [host, setHost] = useState(""),
    [code, setCode] = useState(""),
    [invite, setInvite] = useState("");
  const [mode, setMode] = useState("加入空间"),
    [busy, setBusy] = useState(""),
    [offer, setOffer] = useState(null);
  const [agent, setAgent] = useState(""),
    [trusted, trust] = useState(false),
    [update, allow] = useState(true);
  const [confirm, ask] = useState("");
  let destination = "";
  if (invite.trim().startsWith("iwp."))
    try {
      const d = pairing.decodeInvite(invite);
      destination = new URL(d.host).origin;
    } catch {}
  async function decode(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    try {
      if (file.size > 18000000) throw Error();
      const image = await createImageBitmap(file),
        scale = Math.min(1, 1600 / Math.max(image.width, image.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(image.width * scale);
      canvas.height = Math.floor(image.height * scale);
      const ctx = canvas.getContext("2d");
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      image.close();
      const result = jsQR(
        ctx.getImageData(0, 0, canvas.width, canvas.height).data,
        canvas.width,
        canvas.height,
      );
      if (!result?.data?.startsWith("iwp.")) throw Error();
      setInvite(result.data);
    } catch {
      notice("没有识别到配对码，请使用清晰的二维码图片或粘贴配对码");
    }
  }
  async function synchronize() {
    setBusy("同步中…");
    const r = await invoke("sync");
    await refresh();
    if (r)
      notice(
        (r.conflicts
          ? "有 " + r.conflicts + " 处冲突，已保留编辑内容"
          : "已同步") +
          (r.delivered ? " · 收到 " + r.delivered + " 份供稿" : "") +
          (r.errors.length ? " · " + r.errors[0] : ""),
      );
    setBusy("");
  }
  async function pair() {
    setBusy("配对中…");
    const result = await invoke(
      "pair",
      mode === "加入空间" ? { name, invite } : { host, code, name },
    );
    if (result) {
      setCode("");
      setInvite("");
      ask("");
      setOffer(null);
      await synchronize();
    } else setBusy("");
  }
  async function grant(type) {
    setBusy("生成中…");
    const data = await invoke("remoteGrant", {
      name: type === "invite" ? "新设备" : agent,
      type,
      trusted,
      update,
    });
    if (data) {
      setOffer(data);
      await change("remoteStatus");
    }
    setBusy("");
  }
  async function copy(value) {
    try {
      await navigator.clipboard.writeText(value);
      notice("已复制");
    } catch {
      notice("请手动选择复制");
    }
  }
  return (
    <>
      <h2>{c ? "我的空间" : "跨设备同步"}</h2>
      {!c ? (
        <>
          <p className="muted">
            在多台设备上同步阅读进度、文章和笔记。只在本机阅读或使用 Mac
            供稿接口时，无需设置。
          </p>
          <section className="prefCard">
            <Segments
              values={["加入空间", "创建空间"]}
              value={mode}
              change={setMode}
            />
            <p className="muted">
              {mode === "加入空间"
                ? "在已连接的设备上打开「设置 → 同步 → 添加设备」，获取配对码。"
                : "创建空间需要已部署的 iWonder 同步服务，请向服务管理员获取地址和创建口令。"}
            </p>
            <label>
              设备名称
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={60}
              />
            </label>
            {mode === "加入空间" ? (
              <>
                <label>
                  配对码
                  <textarea
                    autoComplete="off"
                    value={invite}
                    onChange={(e) => setInvite(e.target.value)}
                    placeholder="粘贴一次性配对码"
                  />
                </label>
                <label className="qrPick">
                  读取二维码图片
                  <input type="file" accept="image/*" onChange={decode} />
                </label>
                {invite.trim() && (
                  <div className="hint">
                    {destination ? (
                      <>
                        <b>目标服务 · {destination}</b>
                        <p>
                          仅使用自己设备上生成的配对码。空间成员可以读取同步后的个人内容。
                        </p>
                      </>
                    ) : (
                      <span className="error">配对码不完整</span>
                    )}
                  </div>
                )}
              </>
            ) : (
              <>
                <label>
                  服务地址
                  <input
                    type="url"
                    placeholder="https://…"
                    value={host}
                    onChange={(e) => setHost(e.target.value)}
                  />
                </label>
                <label>
                  创建口令
                  <input
                    type="password"
                    autoComplete="off"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                  />
                </label>
              </>
            )}
            <p className="muted">
              连接后加密同步文章、笔记、会话、生词、收件箱与阅读进度。Vault
              原稿、API
              密钥和本机授权留在设备上。关注专题和每日供稿规则会明文提供给获授权的
              Agent。
            </p>
            {mobile && (
              <small>
                配对凭据保存在此设备的网站数据中。清理数据前请从另一台设备撤销。
              </small>
            )}
            <button
              className="primary"
              disabled={
                !!busy ||
                !name.trim() ||
                !(mode === "加入空间" ? destination : host && code)
              }
              onClick={pair}
            >
              {busy || "连接并同步"}
            </button>
          </section>
        </>
      ) : c.needsPairing ? (
        <div className="setting">
          <b>{c.name} · 需要重新配对</b>
          <small>{c.host}</small>
          <p className="error" role="status">
            {c.issue}
          </p>
          <p className="muted">
            从另一台仍能同步的设备打开「设置 → 同步 →
            添加设备」，获取新的配对码。
          </p>
          <div className="row wrap">
            <button
              className="primary"
              disabled={!!busy}
              onClick={async () => {
                if (await change("unpair")) {
                  setInvite("");
                  setMode("加入空间");
                }
              }}
            >
              断开并重新配对
            </button>
            <button className="soft" disabled={!!busy} onClick={synchronize}>
              {busy || "重试同步"}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="row setting wrap">
            <div>
              <b>{c.name}</b>
              <small>{c.host}</small>
              <small>
                {c.last
                  ? "上次同步 · " + new Date(c.last).toLocaleString()
                  : "尚未同步"}
                {c.pending ? " · " + c.pending + " 份待接收" : ""}
              </small>
            </div>
            <button className="primary" disabled={!!busy} onClick={synchronize}>
              <RefreshCw />
              {busy || "立即同步"}
            </button>
          </div>
          {c.issue && <p className="error">{c.issue}</p>}
          <label className="check setting">
            <input
              type="checkbox"
              checked={!!c.auto}
              onChange={(e) => change("autoSync", e.target.checked)}
            />
            启动时和使用期间每两分钟同步
          </label>
          <div className="row">
            <h2>设备与授权</h2>
            <button
              className="soft"
              disabled={!!busy}
              onClick={() => grant("invite")}
            >
              添加设备
            </button>
          </div>
          <p className="muted">
            只把配对码交给自己的设备，它可以解密整个空间。撤销只能停止未来访问，已下载的副本仍在设备上。
          </p>
          {c.grants.map((g) => (
            <div className="row wrap setting" key={g.id}>
              <div>
                <b>{g.name}</b>
                <small>
                  {g.id === c.id
                    ? "此设备"
                    : g.type === "agent"
                      ? "远程供稿 · " + (g.trusted ? "自动收录" : "收件箱审核")
                      : g.type === "invite"
                        ? "等待配对，十分钟后失效"
                        : "已连接设备"}
                </small>
              </div>
              {g.id !== c.id && (
                <button
                  className="danger"
                  onClick={() => {
                    if (confirm !== g.id) return ask(g.id);
                    change("remoteRevoke", g.id);
                    ask("");
                  }}
                >
                  {confirm === g.id ? "确认撤销" : "撤销"}
                </button>
              )}
            </div>
          ))}
          <details className="setting">
            <summary>添加远程 Agent</summary>
            <p className="muted">
              允许从云端读取每日规则与投递内容。远程令牌不能读取加密书架。待接收稿件暂存在服务端，成功同步后清除。
            </p>
            <label>
              供稿者名称
              <input
                maxLength={60}
                placeholder="供稿 Agent 的名称"
                value={agent}
                onChange={(e) => setAgent(e.target.value)}
              />
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={trusted}
                onChange={(e) => trust(e.target.checked)}
              />
              信任并自动收录
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={update}
                onChange={(e) => allow(e.target.checked)}
              />
              允许更新自己供稿的条目
            </label>
            <button
              className="primary"
              disabled={!!busy}
              onClick={() => grant("agent")}
            >
              <ShieldCheck />
              生成投递令牌
            </button>
          </details>
          <button
            className="danger"
            onClick={() => {
              if (confirm !== "stop") return ask("stop");
              change("unpair");
            }}
          >
            {confirm === "stop" ? "确认断开，保留本地内容" : "断开此设备"}
          </button>
          <small>
            最后一台设备断开前，请先配对其他设备。丢失全部设备后无法恢复云端密钥。
          </small>
        </>
      )}
      {offer && (
        <Modal
          title={typeof offer === "string" ? "配对新设备" : "远程供稿授权"}
          close={() => setOffer(null)}
        >
          {typeof offer === "string" ? (
            <>
              <p>
                在新设备打开「设置 →
                同步」，选择二维码图片或粘贴配对码。十分钟内仅一次有效。
              </p>
              <QRCodeSVG
                className="pairQR"
                value={offer}
                level="M"
                marginSize={4}
                size={365}
                style={{
                  display: "block",
                  width: "min(100%,365px)",
                  height: "auto",
                  margin: "12px auto",
                }}
              />
              <details>
                <summary>查看文本配对码</summary>
                <textarea
                  readOnly
                  value={offer}
                  onFocus={(e) => e.target.select()}
                />
              </details>
              <button className="soft" onClick={() => copy(offer)}>
                <Copy />
                复制配对码
              </button>
            </>
          ) : (
            <>
              <p>
                在 Grok Bot 或其他 Agent 的自定义连接器中选择 Streamable
                HTTP，分别填写下面两项。授权头仅显示一次，请勿粘贴到对话正文中。
              </p>
              {Object.entries({
                "MCP 地址": offer.url.replace(/items$/, "mcp"),
                Authorization: "Bearer " + offer.token,
              }).map(([k, v]) => (
                <div key={k} className="setting">
                  <div className="row">
                    <b>{k}</b>
                    <Icon label={"复制 " + k} onClick={() => copy(v)}>
                      <Copy />
                    </Icon>
                  </div>
                  <code>{v}</code>
                </div>
              ))}
              <p className="muted">
                连接后让 Agent 先用 iwonder_daily 读取偏好，再通过
                iwonder_publish 供稿。定时由 Agent 管理。
              </p>
              <button
                className="link"
                onClick={() =>
                  copy(
                    "每天早上 7 点填充我的 iWonder。先调用 iwonder_daily 读取我的偏好与格式要求，再通过 iwonder_publish 投递。仅依据可靠、可核实的公开来源。",
                  )
                }
              >
                复制每日任务说明
              </button>
              <details>
                <summary>HTTP 与 CLI 参数</summary>
                <code>IWONDER_URL={offer.url}</code>
                <br />
                <code>IWONDER_TOKEN={offer.token}</code>
              </details>
            </>
          )}
          <div className="footer row">
            <button className="primary" onClick={() => setOffer(null)}>
              已保存
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
