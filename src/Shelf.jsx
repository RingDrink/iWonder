import React, { useState } from "react";
import {
  ArrowUpRight,
  FolderOpen,
  RefreshCw,
  Library,
  Cloud,
  BookOpen,
} from "lucide-react";
import {
  useApp,
  Head,
  Back,
  Find,
  Rows,
  Empty,
  Modal,
  Icon,
  Segments,
} from "./shared";
export function Vault() {
  const {
    state,
    invoke,
    change,
    refresh,
    notice,
    byId,
    editNote,
    lib,
    page,
    update,
  } = useApp();
  const [preview, show] = useState(),
    [confirm, ask] = useState(false),
    [pending, setPending] = useState(false);
  const v = state.vault,
    q = page.q || "";
  async function pick(write) {
    setPending(true);
    const data = await invoke("inspectVault", write);
    setPending(false);
    if (data) show(data);
  }
  async function scan() {
    setPending(true);
    const r = await invoke("scanVault");
    setPending(false);
    if (r) {
      await refresh();
      notice(
        "更新 " +
          r.count +
          " 篇 · 写入 " +
          (r.written || 0) +
          " 篇" +
          (r.errors?.length ? " · 存在待处理文件" : ""),
      );
    }
  }
  const list = Object.entries(v?.paths || {}).filter(([id, path]) =>
    (
      path +
      " " +
      (byId.get(id)?.title || "") +
      " " +
      (byId.get(id)?.aliases || []).join(" ")
    )
      .toLowerCase()
      .includes(q.toLowerCase()),
  );
  const files = list.map(([id]) => byId.get(id)).filter(Boolean);
  const notes = lib.notes.filter((n) => list.some(([id]) => id === n.id));
  return (
    <>
      <Back />
      <Head title="资料库">
        {v && (
          <button className="soft" disabled={pending} onClick={scan}>
            <RefreshCw />
            {pending ? "正在扫描…" : "重新扫描"}
          </button>
        )}
      </Head>
      {!v ? (
        <>
          <p>
            可以直接打开 Obsidian 的 Markdown
            文件夹。先预览可读内容，连接后在本机索引正文、别名和双向链接。
          </p>
          <div className="vaultModes">
            <button disabled={pending} onClick={() => pick(false)}>
              <FolderOpen />
              <b>连接已有资料库</b>
              <small>默认只读，保留原目录与插件配置。</small>
            </button>
            <button disabled={pending} onClick={() => pick(true)}>
              <Library />
              <b>从空文件夹开始</b>
              <small>在所选目录的 iWonder 子目录写入笔记与收录内容。</small>
            </button>
          </div>
          {pending && <p>正在解析 Markdown…</p>}
        </>
      ) : (
        <>
          <div className="row wrap">
            <span>{v.root}</span>
            <button className="link" onClick={() => invoke("openVault")}>
              打开文件夹
              <ArrowUpRight />
            </button>
          </div>
          <p className="muted">
            资料库在本机索引。外部编辑后可自动重新扫描，断开后保留索引快照。
          </p>
          <label className="check setting">
            <input
              type="checkbox"
              checked={v.auto}
              onChange={(e) => change("vaultAuto", e.target.checked)}
            />
            自动刷新外部修改
          </label>
          <label className="check setting">
            <input
              type="checkbox"
              checked={v.write}
              onChange={(e) =>
                e.target.checked ? ask(true) : change("vaultWrite", false)
              }
            />
            将笔记和收录内容写到 iWonder/
          </label>
          {v.conflicts?.map((c) => (
            <div className="hint" key={c.id}>
              <b>两端都修改了笔记</b>
              <p>{c.rel}</p>
              <small>保留文件内容，并将 iWonder 中的修改存为另一条笔记。</small>
              <button
                className="soft"
                onClick={() => change("vaultResolve", c.id)}
              >
                保留两个版本
              </button>
            </div>
          ))}
          {v.errors?.length > 0 && (
            <details className="error">
              <summary>有 {v.errors.length} 个文件需要检查</summary>
              {v.errors.map((e, i) => (
                <p key={i}>{e}</p>
              ))}
            </details>
          )}
          <div className="row gap">
            <Find
              value={q}
              set={(q) => update({ q })}
              placeholder="查找文件名、路径或别名"
            />
            <button className="link" onClick={() => change("detachVault")}>
              断开
            </button>
          </div>
          <small>
            {files.length} 篇文档 · {notes.length} 条笔记 · {v.extras.length}{" "}
            个附件
          </small>
          {notes.map((n) => (
            <button key={n.id} className="file" onClick={() => editNote(n)}>
              {n.text.split("\n")[0].slice(0, 80)}
            </button>
          ))}
          {!!v.extras.length && (
            <details>
              <summary>附件、Canvas 与 Bases</summary>
              {v.extras
                .filter((f) => f.includes(q))
                .slice(0, 150)
                .map((path) => (
                  <button
                    className="file"
                    key={path}
                    onClick={() => invoke("openVault", path)}
                  >
                    {path}
                    <ArrowUpRight />
                  </button>
                ))}
            </details>
          )}
          <Rows
            items={files}
            empty={
              q
                ? "没有匹配文件"
                : "目录已连接。可以开始写笔记，或在 Obsidian 中添加文档。"
            }
          />
        </>
      )}
      {preview && (
        <Modal title="连接预览" close={() => show(null)}>
          <p>{preview.root}</p>
          <b>
            {preview.count} 篇文档 · {preview.extras} 个附件
          </b>
          {preview.names.map((f) => (
            <small key={f}>{f}</small>
          ))}
          {preview.errors.map((e, i) => (
            <small className="error" key={i}>
              {e}
            </small>
          ))}
          <p>
            {preview.write
              ? "会将现有及以后的笔记和收录内容写入 iWonder/，同步盘也可能同步这些文件。"
              : "只读取，原目录保持不变。"}
          </p>
          <div className="row footer">
            <button className="link" onClick={() => show(null)}>
              取消
            </button>
            <button
              className="primary"
              onClick={async () => {
                if (await change("mountVault")) show(null);
              }}
            >
              连接资料库
            </button>
          </div>
        </Modal>
      )}
      {confirm && (
        <Modal title="开启写入" close={() => ask(false)}>
          <p>
            全部笔记与已收录内容会以明文 Markdown 写入
            iWonder/。请确认资料库的共享范围。
          </p>
          <button
            className="primary"
            onClick={async () => {
              if (await change("vaultWrite", true)) ask(false);
            }}
          >
            开启写入
          </button>
        </Modal>
      )}
    </>
  );
}
export function Preferences() {
  const { lib, patch, state } = useApp();
  const p = lib.prefs || {},
    save = (d) => patch({ prefs: { ...p, ...d } });
  return (
    <>
      <h2>收录方式</h2>
      <p className="muted">
        对话与原文整理为可独立阅读的文章。笔记直接保留正文。收录时仍可单独调整。
      </p>
      {Object.entries({
        chat: "对话",
        source: "订阅与原文",
        event: "事件",
        article: "文章",
      }).map(([key, label]) => (
        <label className="check setting" key={key}>
          <input
            type="checkbox"
            checked={p.keepByType?.[key] ?? true}
            onChange={(e) =>
              save({ keepByType: { ...p.keepByType, [key]: e.target.checked } })
            }
          />
          {label} · 默认保留原文
        </label>
      ))}
      <label>
        给整理模型的要求
        <textarea
          maxLength={3000}
          placeholder="例如，保留关键分歧和证据出处"
          value={p.rules || ""}
          onChange={(e) => save({ rules: e.target.value })}
        />
      </label>
      <h2>信息流保留时间</h2>
      <p className="muted">
        从最后更新起计算，在启动或刷新时清理。收藏、收录、笔记、生词和时间线等仍引用的内容会保留。完整备份可用于恢复。
      </p>
      {Object.entries({ retention: "事件", rss: "RSS 候选" }).map(
        ([key, label]) => (
          <label key={key} className="row setting">
            {label}
            <select
              value={p[key] || 0}
              onChange={(e) => save({ [key]: Number(e.target.value) })}
            >
              {[0, 7, 14, 30, 90, 365].map((n) => (
                <option key={n} value={n}>
                  {n ? n + " 天" : "一直保留"}
                </option>
              ))}
            </select>
          </label>
        ),
      )}
    </>
  );
}
export function ModelDefaults() {
  const { state, lib, patch } = useApp(),
    prefs = lib.prefs || {};
  const providers = state.models.filter((m) => m.configured);
  if (!providers.length) return null;
  return (
    <>
      <h2>按任务选择模型</h2>
      {Object.entries({
        concept: "概念解释",
        generate: "收件箱整理",
        collect: "收录概要",
        translate: "全文翻译",
        subject: "专题编排",
        digest: "RSS 精选",
      }).map(([mode, label]) => (
        <label className="row setting" key={mode}>
          {label}
          <select
            value={prefs.models?.[mode] || ""}
            onChange={(e) => {
              const models = { ...prefs.models };
              if (!e.target.value) delete models[mode];
              else models[mode] = e.target.value;
              patch({ prefs: { ...prefs, models } });
            }}
          >
            <option value="">跟随默认</option>
            {providers.map((m) => (
              <option value={m.id} key={m.id}>
                {m.model}
              </option>
            ))}
          </select>
        </label>
      ))}
    </>
  );
}
