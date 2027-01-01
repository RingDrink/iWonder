import React, { useState } from "react";
import { Sparkles } from "lucide-react";
import { useApp, Modal } from "./shared";
import editions from "../desktop/digest.cjs";
export function Digest() {
  const { items, lib, state, patch, run, busy, notice, invoke, go, update } =
    useApp();
  const [open, setOpen] = useState(false),
    [error, setError] = useState("");
  if (!items.some((x) => x.id.startsWith("feed-"))) return null;
  const model =
    state.models.find(
      (m) => m.configured && m.id === lib.prefs?.models?.digest,
    ) || state.models.find((m) => m.id === state.active);
  const available = open
    ? editions.candidates({ items, library: lib }).length
    : 0;
  function close() {
    setOpen(false);
    setError("");
  }
  async function generate() {
    setError("");
    try {
      const edition = await run({ mode: "digest" }, "digest");
      patch({ edition });
      update({ filter: "全部", visible: 25 });
      close();
      notice("已选出 " + edition.items.length + " 篇，完整信息流仍在下方");
    } catch (e) {
      setError(e.message);
    }
  }
  return (
    <>
      <button
        className="soft digest"
        aria-label="AI 精选"
        onClick={() => setOpen(true)}
      >
        <Sparkles />
        精选
      </button>
      {open && (
        <Modal
          title="AI 精选"
          close={() => {
            if (!busy) close();
          }}
        >
          <p>
            从最近的 {available}{" "}
            条订阅中挑选值得读的内容，合并相似报道，用中文写导读。
          </p>
          {model ? (
            <p className="muted">
              将标题、来源、日期、摘要、关注专题和每日规则发送给 {model.model}
              。使用你的模型额度。精选仅调整本机展示，原始条目不变。
            </p>
          ) : (
            <p className="muted">
              先连接一个模型，就可以从订阅内容中生成中文导读。
            </p>
          )}
          {lib.edition && (
            <div className="row wrap setting">
              <small>
                上次精选 · {new Date(lib.edition.time).toLocaleString()}
              </small>
              <button
                className="link"
                disabled={!!busy}
                onClick={() => {
                  patch({ edition: null });
                  close();
                }}
              >
                恢复原始信息流
              </button>
            </div>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <div className="row footer">
            {busy === "digest" ? (
              <button className="link" onClick={() => invoke("cancel")}>
                停止整理
              </button>
            ) : (
              <button className="link" onClick={close}>
                取消
              </button>
            )}
            {model ? (
              <button
                className="primary"
                disabled={!!busy || !available}
                onClick={generate}
              >
                {busy === "digest" ? "精选中…" : "生成精选"}
              </button>
            ) : (
              <button
                className="primary"
                onClick={() => {
                  close();
                  go("ai", "settings");
                }}
              >
                连接模型
              </button>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
