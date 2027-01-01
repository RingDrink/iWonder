import React, { useState } from "react";
import {
  ArrowRight,
  ChevronRight,
  Plus,
  FileUp,
  FolderOpen,
  RefreshCw,
  ShieldCheck,
  Download,
  Copy,
} from "lucide-react";
import {
  useApp,
  Head,
  Icon,
  Segments,
  Modal,
  Empty,
  shortDate,
} from "./shared";
import { offline, mobile } from "./portable";
import { Connect, Effort } from "./Chat";
import { Cloud } from "./Cloud";
import { Preferences, ModelDefaults } from "./Shelf";
export function Inbox() {
  const {
    state,
    lib,
    patch,
    go,
    invoke,
    busy,
    generate,
    previewPlan,
    change,
    read,
    refresh,
    page,
    update,
    notice,
  } = useApp();
  const [input, setInput] = useState("");
  const [del, setDel] = useState("");
  const tab = page.tab || "待整理";
  const list = lib.inbox.filter((t) => Boolean(t.done) === (tab === "已完成"));
  const active =
    state.models.find(
      (m) => m.configured && m.id === lib.prefs?.models?.generate,
    ) || state.models.find((m) => m.id === state.active);
  function add() {
    if (!input.trim()) return;
    patch({
      inbox: [
        { id: crypto.randomUUID(), input: input.trim(), time: Date.now() },
        ...lib.inbox,
      ],
    });
    setInput("");
    update({ tab: "待整理" });
  }
  return (
    <>
      <Head title="收件箱">
        <button className="soft" onClick={() => read()}>
          <FileUp />
          导入文件
        </button>
      </Head>
      <div className="composer">
        <textarea
          value={input}
          maxLength={40000}
          placeholder="记下一个问题，或粘贴想整理的原文…"
          onChange={(e) => setInput(e.target.value)}
        />
        <div className="row">
          <small>先存到本机，稍后再整理</small>
          <button className="primary" disabled={!input.trim()} onClick={add}>
            <Plus />
            存入
          </button>
        </div>
      </div>
      {state.queue?.map((row) => (
        <div className="setting row wrap" key={row.id}>
          <div>
            <b>{row.title}</b>
            <small>
              {row.name} · {row.count} 条待审核
            </small>
          </div>
          <div className="actions">
            <button
              className="soft"
              onClick={async () => {
                const r = await invoke("review", row.id);
                if (r) previewPlan(r);
              }}
            >
              预览供稿
            </button>
            <button className="link" onClick={() => change("discard", row.id)}>
              忽略
            </button>
          </div>
        </div>
      ))}
      {state.folder && (
        <>
          <div className="row">
            <h2>Agent 投递</h2>
            <Icon label="刷新投递" onClick={refresh}>
              <RefreshCw />
            </Icon>
          </div>
          <small>{state.folder}</small>
          {state.files.length ? (
            state.files.map((f) => (
              <button className="file" key={f} onClick={() => read(f)}>
                {f}
                <ChevronRight />
              </button>
            ))
          ) : (
            <p className="muted">目录中还没有 JSON 或 Markdown 文件。</p>
          )}
        </>
      )}
      <Segments
        value={tab}
        change={(tab) => update({ tab })}
        values={["待整理", "已完成"]}
      />
      {tab === "待整理" && (
        <p className="muted">
          {active
            ? "整理时会将所选材料发送给 " +
              active.model +
              "，可能产生 API 费用。"
            : "未配置 AI 时，可以先保存材料，或直接导入 Agent 内容包。"}
          链接仅作记录，整理网页请粘贴原文。
        </p>
      )}
      {!list.length && (
        <Empty>
          {tab === "待整理"
            ? "没有待整理的材料"
            : "整理后确认收录的简报会出现在这里。"}
        </Empty>
      )}
      {list.map((t) => (
        <div className="task" key={t.id}>
          <small>{shortDate(t.time)}</small>
          <p>{t.input}</p>
          <div className="row">
            {t.done ? (
              <button className="link" onClick={() => go(t.done)}>
                阅读简报 <ArrowRight />
              </button>
            ) : active ? (
              <button
                className="soft"
                disabled={!!busy}
                onClick={() =>
                  /^https?:\/\/\S+$/i.test(t.input)
                    ? notice("请粘贴网页原文，模型无法直接读取网址")
                    : generate(t)
                }
              >
                {busy === t.id ? "整理中…" : "整理成简报"}
              </button>
            ) : (
              <button className="link" onClick={() => go("ai", "settings")}>
                配置模型 <ArrowRight />
              </button>
            )}
            {busy === t.id ? (
              <button className="link" onClick={() => invoke("cancel")}>
                取消
              </button>
            ) : (
              <button
                className="danger"
                onClick={() => {
                  if (del !== t.id) return setDel(t.id);
                  patch({ inbox: lib.inbox.filter((x) => x !== t) });
                }}
              >
                {del === t.id ? "确认移除" : "移除"}
              </button>
            )}
          </div>
        </div>
      ))}
    </>
  );
}
import { PreviewBlocks } from "./Subject";
export function ImportPreview({ data, close, accept }) {
  const [confirm, setConfirm] = useState(false);
  return (
    <Modal
      title={
        data.progress
          ? "合并离线记录"
          : data.backup
            ? "恢复整库备份"
            : "收录预览"
      }
      close={close}
      wide
    >
      {data.progress ? (
        <p>
          将新增 {data.notes} 条笔记、{data.saved} 条收藏和 {data.history}{" "}
          条阅读历史{data.words ? "、" + data.words + " 个生词" : ""}
          。已存在的记录保留原样。
        </p>
      ) : data.backup ? (
        <p>
          将用备份中的 {data.count} 条内容和个人书架替换本机资料。
          {mobile
            ? "请先导出当前备份，恢复会断开空间。"
            : "恢复前会在应用数据目录保存一份明文 before-restore.json，替换上一次自动副本。将断开同步和资料库，撤销本机 Agent 授权，模型设置保留。"}
        </p>
      ) : (
        <>
          <p>
            新增 {data.added} 条 · 更新 {data.updates} 条 · 跳过 {data.skipped}{" "}
            条相同内容
          </p>
          {(data.task || data.term || data.assisted) && (
            <p>AI 整理结果，请核实后再收录。</p>
          )}
          {data.items.map((i) => (
            <details
              key={i.id}
              open={!!(data.task || data.term || data.subject)}
            >
              <summary>
                {{
                  concept: "概念",
                  timeline: "时间线",
                  topic: "专题",
                  article: "文章",
                  source: "原文",
                }[i.kind] || "简报"}{" "}
                · {i.title}
              </summary>
              <small>
                {i.source} {i.url}
              </small>
              {data.previous?.find((v) => v.id === i.id) && (
                <details>
                  <summary>查看将被替换的旧版本</summary>
                  <p className="pre">
                    {data.previous.find((v) => v.id === i.id).body}
                  </p>
                </details>
              )}
              <p>{i.summary}</p>
              <p className="pre">{i.body}</p>
              <PreviewBlocks item={i} />
            </details>
          ))}
        </>
      )}
      <div className="row footer">
        <button className="link" onClick={close}>
          取消
        </button>
        {(data.progress || data.backup || data.items.length > 0) && (
          <button
            className="primary"
            onClick={() => {
              if ((data.backup || data.updates) && !confirm)
                return setConfirm(true);
              accept();
            }}
          >
            {confirm
              ? "确认覆盖"
              : data.backup
                ? "恢复备份"
                : data.updates
                  ? "更新内容"
                  : "确认收录"}
          </button>
        )}
      </div>
    </Modal>
  );
}
function Models() {
  const { state, change, run, busy, notice, invoke, refresh } = useApp();
  const [checkError, setCheckError] = useState(null);
  const [choices, setChoices] = useState({}),
    [pending, setPending] = useState("");
  const [edit, setEdit] = useState(null);
  const [del, setDel] = useState("");
  async function save(e) {
    e.preventDefault();
    if (await change("model", edit)) {
      setCheckError(null);
      setEdit(null);
      notice("已设为默认模型，尚未发起请求");
    }
  }
  const modelRow = (m) => (
    <div className="setting" key={m.id}>
      <div className="row wrap">
        <div>
          <strong>
            {m.id === "codex"
              ? "ChatGPT 订阅"
              : m.id === "openai"
                ? "OpenAI API"
                : m.name}
          </strong>
          {state.active === m.id && <span className="badge">默认</span>}
          <small>
            {m.id === "codex"
              ? "已连接 · 使用订阅额度"
              : m.configured
                ? m.model
                : m.id === "openai"
                  ? "使用 API Key，单独计费"
                  : m.model || "OpenAI 兼容端点"}
          </small>
        </div>
        <div className="actions wrap">
          {m.configured && state.active !== m.id && (
            <button className="link" onClick={() => change("activate", m.id)}>
              设为默认
            </button>
          )}
          {m.configured && (
            <button
              className="danger"
              onClick={async () => {
                if (del !== m.id) return setDel(m.id);
                setCheckError(null);
                await change("remove", m.id);
                setEdit(null);
                setDel("");
              }}
            >
              {del === m.id ? "确认移除" : "移除"}
            </button>
          )}
          {m.id !== "codex" && (
            <button
              className="soft"
              onClick={() =>
                setEdit(edit?.id === m.id ? null : { ...m, key: "" })
              }
            >
              {edit?.id === m.id ? "收起" : m.configured ? "编辑" : "配置"}
            </button>
          )}
        </div>
      </div>
      {m.configured && (
        <div className="row wrap modelLine">
          {(choices[m.id] || m.choices)?.length > 0 && (
            <label className="modelField">
              模型
              <select
                aria-label="可用模型"
                value={m.model}
                onChange={(e) =>
                  change("chooseModel", { id: m.id, model: e.target.value })
                }
              >
                {[...new Set([m.model, ...(choices[m.id] || m.choices)])].map(
                  (v) => (
                    <option key={v}>{v}</option>
                  ),
                )}
              </select>
            </label>
          )}
          {m.id === "codex" && m.efforts?.length > 0 && (
            <label className="modelField">
              推理强度
              <Effort model={m} disabled={!!pending || !!busy} />
            </label>
          )}
          <button
            className="link"
            disabled={!!pending}
            onClick={async () => {
              setPending(m.id);
              setCheckError(null);
              const values = await invoke("listModels", m.id, (message) =>
                setCheckError({ id: m.id, message }),
              );
              setPending("");
              if (values) {
                if (m.id === "codex") await refresh();
                else setChoices({ ...choices, [m.id]: values });
                notice("连接成功 · " + values.length + " 个模型");
              }
            }}
          >
            {pending === m.id ? "连接中…" : "检查连接与模型列表"}
          </button>
        </div>
      )}
      {m.configured && checkError?.id === m.id && (
        <small role="alert" className="error">
          {checkError.message}
        </small>
      )}
      {edit?.id === m.id && (
        <form onSubmit={save}>
          <label>
            服务地址
            <input
              disabled={m.id !== "custom"}
              value={edit.base}
              onChange={(e) => setEdit({ ...edit, base: e.target.value })}
            />
          </label>
          <label>
            模型 ID
            <input
              required
              value={edit.model}
              onChange={(e) => setEdit({ ...edit, model: e.target.value })}
            />
          </label>
          <label>
            API Key
            <input
              type="password"
              autoComplete="off"
              placeholder={m.configured ? "留空保留原密钥" : "仅本机服务可留空"}
              value={edit.key}
              onChange={(e) => setEdit({ ...edit, key: e.target.value })}
            />
          </label>
          <button className="primary">保存并使用</button>
        </form>
      )}
    </div>
  );
  const subscription = state.models.find((m) => m.id === "codex");
  const api = state.models.find((m) => m.id === "openai");
  return (
    <>
      <h2>OpenAI</h2>
      <section className="prefCard">
        {!mobile &&
          (subscription ? (
            modelRow(subscription)
          ) : (
            <div className="row wrap setting">
              <div>
                <strong>ChatGPT 订阅</strong>
                <small>通过本机 Codex 登录，使用订阅额度。</small>
              </div>
              <Connect />
            </div>
          ))}
        {api && modelRow(api)}
      </section>
      <h2>其他模型服务</h2>
      <p className="muted">
        {mobile ? "API Key 仅在本次会话有效。" : "密钥由系统安全存储加密。"}API
        调用可能单独计费。
      </p>
      <section className="prefCard">
        {state.models
          .filter((m) => !["codex", "openai"].includes(m.id))
          .map(modelRow)}
      </section>
      <ModelDefaults />
    </>
  );
}
function Agents() {
  const { state, invoke, refresh, change, notice, lib, patch, update } =
    useApp();
  const [trusted, trust] = useState(false),
    [canUpdate, allowUpdate] = useState(false);
  const [name, setName] = useState(""),
    [allow, setAllow] = useState(false),
    [token, setToken] = useState("");
  async function grant() {
    const key = await invoke("grant", {
      name,
      read: allow,
      trusted,
      update: canUpdate,
    });
    if (key) {
      setToken(key);
      setName("");
      setAllow(false);
      trust(false);
      allowUpdate(false);
      await refresh();
    }
  }
  return (
    <>
      <h2>供稿偏好</h2>
      <p className="muted">
        在 Bot 里安排投递时间。这里的偏好会随关注专题一起提供给获授权的 Agent。
      </p>
      <details className="prefCard">
        <summary>编辑供稿规则</summary>
        <label>
          整理偏好
          <textarea
            maxLength={3000}
            placeholder={state.daily?.rules}
            value={lib.prefs?.daily || ""}
            onChange={(e) =>
              patch({ prefs: { ...lib.prefs, daily: e.target.value } })
            }
          />
        </label>
        <details>
          <summary>查看生效规则</summary>
          <p>{lib.prefs?.daily?.trim() || state.daily?.rules}</p>
        </details>
      </details>
      <h2>其他接入方式</h2>
      <details className="prefCard">
        <summary>独立授权 · 本机 MCP 或 HTTP</summary>
        <p className="muted">
          为每个 Agent
          单独设置权限，可随时撤销。笔记、书架、密钥和收件箱始终不向接口开放。
        </p>
        <label>
          Agent 名称
          <input
            placeholder="例如 Codex 或 Claude Code"
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={allow}
            onChange={(e) => setAllow(e.target.checked)}
          />
          允许读取公共简报和概念（不含私人收录与资料库）
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={trusted}
            onChange={(e) => trust(e.target.checked)}
          />
          信任此 Agent，供稿自动收录到信息流
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={canUpdate}
            onChange={(e) => allowUpdate(e.target.checked)}
          />
          允许更新自己提交的条目
        </label>
        <button
          disabled={!name.trim() || !!token}
          className="primary"
          onClick={grant}
        >
          <ShieldCheck />
          生成授权
        </button>
        {token && (
          <div className="hint">
            <p>令牌仅显示这一次，请交给可信的本机 Agent 并妥善保管。</p>
            <code>{token}</code>
            <div className="actions">
              <button
                className="soft"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(token);
                    notice("已复制，请妥善保管");
                  } catch {
                    notice("请手动选择令牌复制");
                  }
                }}
              >
                <Copy />
                复制
              </button>
              <button className="link" onClick={() => setToken("")}>
                已保存
              </button>
            </div>
          </div>
        )}
        {state.agent.url && (
          <p>
            GET / POST　<code>{state.agent.url}</code>
          </p>
        )}
        {state.agent.url && state.agent.tool && (
          <details className="setting">
            <summary>连接本机 MCP</summary>
            <p>
              在客户端添加 stdio 服务，命令为
              node，参数为下方文件的完整路径。使用 Node.js 22 或更高版本。
            </p>
            <code>{state.agent.tool}</code>
            <button
              className="link"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(state.agent.tool);
                  notice("已复制路径");
                } catch {
                  notice("请手动复制路径");
                }
              }}
            >
              <Copy />
              复制路径
            </button>
            <p>
              在客户端的密钥设置中将 IWONDER_TOKEN 设为本次令牌。保持 iWonder
              运行。先让 Agent 调用 iwonder_daily 获取供稿规则。
            </p>
          </details>
        )}
        {state.agent.grants
          .filter((g) => g.id !== "local-cli")
          .map((g) => (
            <div className="row setting" key={g.id}>
              <div>
                {g.name}
                <small>
                  {g.read ? "可读内容并写入" : "仅写入"} ·{" "}
                  {g.trusted !== true ? "先审核" : "自动收录"} ·{" "}
                  {g.update === false ? "仅新增" : "可更新自己的供稿"}
                </small>
              </div>
              <button
                className="danger"
                onClick={() => {
                  setToken("");
                  change("revoke", g.id);
                }}
              >
                撤销
              </button>
            </div>
          ))}
      </details>
      <details className="prefCard">
        <summary>文件夹投递{state.folder ? " · 已连接" : ""}</summary>
        <p className="muted">
          选择一个已同步的专用文件夹。外部 Agent 可在电脑关机时把 JSON 或
          Markdown
          存到同一云盘。默认在收件箱确认导入，也可授权信任的专用目录自动收录。Markdown
          仅供自己阅读，不向 Agent 开放。
        </p>
        {state.folder && (
          <>
            <p>{state.folder}</p>
            <label className="check">
              <input
                type="checkbox"
                checked={state.trustedFolder}
                onChange={(e) => change("trustFolder", e.target.checked)}
              />
              信任目录并自动收录（含现有文件，每个文件最多 2 MiB）
            </label>
          </>
        )}
        <div className="actions">
          <button className="soft" onClick={() => change("folder", false)}>
            <FolderOpen />
            选择目录
          </button>
          {state.folder && (
            <button className="danger" onClick={() => change("folder", true)}>
              断开
            </button>
          )}
        </div>
      </details>
      <details className="prefCard">
        <summary>远程供稿 · 同步空间</summary>
        <p className="muted">
          无法在这台电脑执行命令的
          Bot，可通过同步服务投递。连接空间后选择「添加远程 Agent」。
        </p>
        <button className="soft" onClick={() => update({ tab: "同步" })}>
          设置远程供稿 <ArrowRight />
        </button>
      </details>
    </>
  );
}
function MacPublisher() {
  const { state, change, invoke, notice } = useApp();
  const publisher = state.agent.grants.find((g) => g.id === "local-cli");
  return (
    <>
      <h2>Mac 供稿接口</h2>
      <section className="prefCard">
        <div className="row wrap">
          <strong>{publisher ? "已启用 · 仅新增" : "接收 Bot 供稿"}</strong>
          {publisher ? (
            <button
              className="danger"
              onClick={() => change("revoke", "local-cli")}
            >
              停用接口
            </button>
          ) : (
            <button
              className="primary"
              onClick={() => change("startPublisher")}
            >
              启用 Mac 供稿接口
            </button>
          )}
        </div>
        <p className="muted">
          适用于能在这台 Mac 上执行命令的 Bot，无需同步空间。请保持 iWonder
          运行。
        </p>
        {publisher && (
          <>
            <label className="check">
              <input
                type="checkbox"
                checked={publisher.trusted === true}
                onChange={(e) =>
                  change("setLocalAutoCollect", e.target.checked)
                }
              />
              自动收录 Mac 供稿接口的新稿
            </label>
            <small>
              {publisher.trusted
                ? "新稿直接进入信息流，已有待审稿不变。"
                : "新稿进入收件箱，确认后收录。"}
            </small>
            <div className="row wrap commandLine">
              <code>~/.local/bin/iwonder</code>
              <button
                className="link"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText("~/.local/bin/iwonder");
                    notice("已复制供稿命令");
                  } catch {
                    notice("请手动复制命令");
                  }
                }}
              >
                复制命令
              </button>
            </div>
            <small>
              首次让 Bot 运行上面的命令读取要求。之后直接告诉它想看什么。
            </small>
            <button
              className="link"
              onClick={() => invoke("introducePublisher")}
            >
              在 Grok Bot 中预填连接说明 <ArrowRight />
            </button>
          </>
        )}
        <small>
          同一 Mac
          账号下的程序可读取供稿偏好并投递，不能读取书架或覆盖旧稿。需要 Node.js
          22 或更高版本。
        </small>
      </section>
    </>
  );
}
function Interests() {
  const { lib, items, patch } = useApp();
  const [query, search] = useState(""),
    [limit, more] = useState(10);
  const counts = React.useMemo(() => {
    const m = new Map();
    for (const x of items)
      for (const t of x.topics) m.set(t, (m.get(t) || 0) + 1);
    return m;
  }, [items]);
  const selected = lib.interests;
  const available = [...counts.keys()]
    .filter(
      (t) =>
        !selected.includes(t) &&
        t.toLowerCase().includes(query.trim().toLowerCase()),
    )
    .sort((a, b) => counts.get(b) - counts.get(a));
  const chips = (list, on) => (
    <div className="chips">
      {list.map((t) => (
        <button
          key={t}
          aria-pressed={on}
          onClick={() =>
            patch({
              interests: on
                ? selected.filter((k) => k !== t)
                : [...selected, t],
            })
          }
        >
          {t}
          {on ? " ×" : ""}
        </button>
      ))}
    </div>
  );
  return (
    <>
      <h2>关注的专题</h2>
      <section className="prefCard">
        <strong>已关注 {selected.length} 个</strong>
        <small>关注的专题会排在发现页前面，点击已关注的专题即可取消。</small>
        {chips(selected, true)}
        <input
          type="search"
          aria-label="搜索专题"
          placeholder="搜索专题"
          value={query}
          onChange={(e) => {
            search(e.target.value);
            more(10);
          }}
        />
        {chips(available.slice(0, limit), false)}
        {!available.length && <small>没有匹配的未关注专题</small>}
        {available.length > limit && (
          <button className="link" onClick={() => more(limit + 20)}>
            显示更多专题
          </button>
        )}
        {limit > 10 && (
          <button className="link" onClick={() => more(10)}>
            收起专题
          </button>
        )}
      </section>
    </>
  );
}
export function Settings() {
  const { lib, patch, page, update, read, saveFile, state, change, go } =
    useApp();
  const tab =
    page.tab ||
    (page.id === "cloud" ? "同步" : page.id === "ai" ? "AI 服务" : "阅读");
  const themes = ["day", "night", "auto"],
    names = ["浅色", "深色", "跟随系统"];
  return (
    <div className="settings">
      <Head title="设置" />
      <Segments
        values={
          offline
            ? ["阅读", "数据"]
            : [
                "阅读",
                "收录",
                "AI 服务",
                ...(!mobile ? ["Agent"] : []),
                "同步",
                "数据",
              ]
        }
        value={tab}
        change={(tab) => update({ tab })}
      />
      {state.notice && <p className="error">{state.notice}</p>}
      {tab === "阅读" ? (
        <>
          <h2>外观</h2>
          <Segments
            values={names}
            value={names[themes.indexOf(lib.theme)]}
            change={(v) => patch({ theme: themes[names.indexOf(v)] })}
          />
          <label className="row setting">
            正文字号 · {lib.size}px
            <input
              aria-label="正文字号"
              type="range"
              min={16}
              max={24}
              value={lib.size}
              onChange={(e) => patch({ size: +e.target.value })}
            />
          </label>
          <label className="check setting">
            <input
              type="checkbox"
              checked={lib.marks}
              onChange={(e) => patch({ marks: e.target.checked })}
            />
            显示概念虚线
          </label>
          <p className="sample" style={{ fontSize: lib.size }}>
            每一个问题，都是探索的起点。
          </p>
          {!!(lib.muted?.length || lib.hidden?.length) && (
            <>
              <h2>信息流隐藏项</h2>
              {lib.muted?.map((source) => (
                <button
                  className="file"
                  key={source}
                  onClick={() =>
                    patch({ muted: lib.muted.filter((t) => t !== source) })
                  }
                >
                  {source}
                  <small>恢复来源</small>
                </button>
              ))}
              {!!lib.hidden?.length && (
                <button className="soft" onClick={() => patch({ hidden: [] })}>
                  恢复隐藏的 {lib.hidden.length} 条内容
                </button>
              )}
            </>
          )}
          <Interests />
          {!offline && !mobile && (
            <>
              <h2>新闻阅读</h2>
              <section className="prefCard">
                <label className="check">
                  <input
                    type="checkbox"
                    checked={!!state.fetchCovers}
                    onChange={(e) => change("fetchCovers", e.target.checked)}
                  />
                  自动获取原文配图
                </label>
                <small>
                  公开新闻缺图时访问原文和图片网站，图片缓存在本机。无图时显示主题插画。
                </small>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={!!state.autoTerms}
                    disabled={
                      !state.autoTerms &&
                      !state.models.some((m) => m.id === "codex")
                    }
                    onChange={(e) => change("autoTerms", e.target.checked)}
                  />
                  用 ChatGPT 自动补充概念卡
                </label>
                <small>
                  已有概念会自动匹配。启用后，将接口新收录的公开新闻标题和摘要发送给
                  ChatGPT，使用订阅额度。
                  {!state.models.some((m) => m.id === "codex")
                    ? "请先在 AI 服务里连接 ChatGPT。"
                    : ""}
                </small>
              </section>
            </>
          )}
        </>
      ) : tab === "同步" ? (
        <Cloud />
      ) : tab === "收录" ? (
        <Preferences />
      ) : tab === "AI 服务" ? (
        <Models />
      ) : tab === "Agent" ? (
        <>
          {state.platform === "darwin" && <MacPublisher />}
          <Agents />
        </>
      ) : offline ? (
        <>
          <h2>离线阅读包</h2>
          <p>
            本页只包含阅读内容。收藏和笔记保存在此浏览器，清理缓存或换设备前请导出。用桌面版的「导入或恢复」合并新增记录，同
            ID 笔记不会覆盖。
          </p>
          <button className="primary" onClick={() => saveFile("progress")}>
            导出阅读记录
          </button>
        </>
      ) : (
        <>
          <h2>备份与迁移</h2>
          <section className="prefCard">
            <p>
              已收录 {state.items.length} 条内容，{lib.notes.length} 条笔记。
            </p>
            <p className="muted">
              完整备份含笔记、收件箱、收藏、历史和阅读偏好，使用明文
              JSON，请妥善保管。模型密钥与 Agent 授权不随备份导出。
            </p>
            <div className="actions wrap">
              <button className="primary" onClick={() => saveFile("backup")}>
                <Download />
                完整备份
              </button>
              <button className="soft" onClick={() => read()}>
                <FileUp />
                导入或恢复
              </button>
              <button
                className="soft"
                onClick={() => saveFile("export")}
                disabled={!lib.notes.length}
              >
                导出笔记
              </button>
            </div>
            <small>私人收录与资料库文档仅包含在完整备份中。</small>
          </section>
          {!mobile && (
            <>
              <h2>本地资料库</h2>
              <button className="soft" onClick={() => go(null, "vault")}>
                <FolderOpen />
                {state.vault ? "管理资料库" : "连接 Obsidian 资料库"}
              </button>
            </>
          )}
          {!mobile && (
            <>
              <h2>离线阅读包</h2>
              <p className="muted">
                把公共文章和概念打包为单个 HTML
                文件，包含自己导入的内容。不会附带私人笔记、收藏和阅读历史。用浏览器打开后可离线阅读，在设置中导出新增记录。
              </p>
              <button className="soft" onClick={() => saveFile("portable")}>
                导出离线阅读包
              </button>
            </>
          )}
        </>
      )}
    </div>
  );
}
