import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  History,
  Plus,
  X,
  AtSign,
  Square,
  ArrowUp,
  BookOpen,
  Copy,
  Check,
  PenLine,
  Trash2,
  MessagesSquare,
  ArrowRight,
  CornerDownLeft,
  RotateCcw,
} from "lucide-react";
import { useApp, Modal, Icon, Find, shortDate, Empty } from "./shared";
import { Rich } from "./Reader";
import protection from "../desktop/scope.cjs";
import { mobile } from "./portable";
export function Effort({ model, disabled }) {
  const { change } = useApp();
  if (model?.id !== "codex") return null;
  if (!model.efforts?.length) return null;
  return (
    <select
      aria-label="推理强度"
      title="推理强度（Effort）· 按模型保存"
      disabled={disabled}
      value={model.effort || ""}
      onChange={(e) =>
        change("chooseEffort", { model: model.model, effort: e.target.value })
      }
    >
      <option value="">默认强度</option>
      {model.efforts.map((level) => (
        <option key={level} value={level}>
          {level}
        </option>
      ))}
    </select>
  );
}
export function Connect({ onDone }) {
  const { invoke, refresh, notice } = useApp();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      <button
        className="primary"
        disabled={pending}
        onClick={async () => {
          setPending(true);
          setError("");
          const result = await invoke("connect", undefined, setError);
          setPending(false);
          if (result) {
            await refresh();
            notice("已连接 ChatGPT · " + result);
            onDone?.();
          }
        }}
      >
        {pending ? "正在连接…" : "连接 ChatGPT"}
      </button>
      {error && (
        <small role="alert" className="error">
          {error}
        </small>
      )}
    </>
  );
}
export function CollectDialog({ item, close }) {
  const { state, lib, run, refresh, go, notice, busy, invoke } = useApp();
  const type = item.type,
    personal = type === "note",
    structured = ["topic", "concept", "timeline"].includes(type);
  const [keep, setKeep] = useState(
    lib.prefs?.keepByType?.[type] ?? lib.prefs?.keep ?? true,
  );
  const model =
    state.models.find(
      (m) => m.configured && m.id === lib.prefs?.models?.collect,
    ) || state.models.find((m) => m.id === state.active);
  const useAI = !structured && !personal && !!model;
  const [error, setError] = useState("");
  async function accept(skip = false) {
    try {
      const id = await run(
        { mode: "collect", type, id: item.id, keep, useAI: useAI && !skip },
        "collect",
      );
      await refresh();
      close();
      notice("已收录到书架");
      if (!structured) go(id, "read", false, "", true);
    } catch (e) {
      setError(e.message);
    }
  }
  return (
    <Modal
      title="收录"
      close={() => {
        if (!busy) close();
      }}
    >
      <h3>{item.title}</h3>
      <div className="outputs">
        {(structured
          ? ["原有结构", "关联链接"]
          : personal
            ? ["笔记原貌", "概念", "专题"]
            : ["文章", "概念", "专题"]
        ).map((t) => (
          <span key={t}>{t}</span>
        ))}
      </div>
      <p className="muted">
        {structured
          ? "将当前条目固定在书架，保留原有结构和链接。后续更新可查看历史版本。"
          : personal
            ? "保留笔记正文，仅关联已有概念。日后修改笔记不会改变这份快照。"
            : useAI
              ? "用 " +
                model.model +
                " 整理概要并关联概念。原始内容会发给模型。"
              : "当前未连接模型，将使用已有摘要或回答摘录，关联已有概念。"}
      </p>
      {!personal && !structured && (
        <label className="check setting">
          <input
            type="checkbox"
            checked={keep}
            onChange={(e) => setKeep(e.target.checked)}
          />
          保留原文
        </label>
      )}
      {!personal && !structured && (
        <small>
          仅影响这次收录的副本。
          {type === "chat" ? "会话历史仍保留。" : "信息流保留期限由设置控制。"}
        </small>
      )}
      {error && (
        <p className="error" role="alert">
          {error}{" "}
          {useAI && (
            <button
              className="link"
              disabled={!!busy}
              onClick={() => accept(true)}
            >
              用已有摘要或摘录直接收录
            </button>
          )}
        </p>
      )}
      <div className="footer row">
        {busy === "collect" ? (
          <button className="soft" onClick={() => invoke("cancel")}>
            停止整理
          </button>
        ) : (
          <button className="link" onClick={close}>
            取消
          </button>
        )}
        <button className="primary" disabled={!!busy} onClick={() => accept()}>
          {busy === "collect" ? "正在整理…" : "确认收录"}
        </button>
      </div>
    </Modal>
  );
}
function References({ refs, set, close }) {
  const { lib, items, topics } = useApp();
  const [q, search] = useState("");
  const all = useMemo(
    () => [
      ...lib.notes
        .filter((n) => n.text.trim())
        .map((n) => ({
          id: n.id,
          label: n.text.trim().slice(0, 60),
          type: "笔记",
        })),
      ...items.map((x) => ({
        id: x.id,
        label: x.title,
        type: {
          event: "事件",
          article: "文章",
          concept: "概念",
          timeline: "时间线",
          topic: "专题",
          source: "原文",
        }[x.kind],
        extra: [x.english, ...(x.aliases || [])].join(" "),
      })),
      ...topics.map((name) => ({
        id: "topic:" + name,
        label: name,
        type: "专题合集",
      })),
      { id: "list:saved", label: "我的收藏", type: "集合" },
    ],
    [items, topics, lib.notes],
  );
  const hits = all
    .filter((x) =>
      (x.label + " " + (x.extra || ""))
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
    )
    .slice(0, 80);
  return (
    <div className="picker">
      <div className="row">
        <Find
          value={q}
          set={search}
          focus
          placeholder="文章、概念、专题、笔记、收藏"
        />
        <Icon label="关闭引用" onClick={close}>
          <X />
        </Icon>
      </div>
      <div className="pickRows">
        {hits.length === 0 && <small>没有可引用的内容</small>}
        {hits.map(({ id, type, label }) => {
          const selected = refs.some((r) => r.id === id && !r.quote);
          return (
            <button
              key={id}
              onClick={() => {
                set(
                  selected
                    ? refs.filter((r) => r.id !== id || r.quote)
                    : [...refs, { id, label }],
                );
                close();
              }}
            >
              <small>{type}</small>
              <span>{label}</span>
              {selected && <Check />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
function HistoryList({ select, close }) {
  const { lib, patch } = useApp();
  const [q, set] = useState(""),
    [edit, rename] = useState(null),
    [del, setDel] = useState("");
  const list = (lib.chats || []).filter(
    (c) =>
      !q ||
      c.title.includes(q) ||
      c.messages.some((m) => m.content.includes(q)),
  );
  return (
    <div className="log">
      <div className="row">
        <Find value={q} set={set} placeholder="查找对话" focus />
        <Icon label="回到对话" onClick={close}>
          <X />
        </Icon>
      </div>
      {!list.length && <Empty>暂无对话</Empty>}
      {list.map((c) => (
        <div className="row historyRow" key={c.id}>
          {edit?.id === c.id ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!edit.title.trim()) return;
                patch({
                  chats: lib.chats.map((x) =>
                    x.id === c.id ? { ...x, title: edit.title.trim() } : x,
                  ),
                });
                rename(null);
              }}
            >
              <input
                aria-label="对话名称"
                autoFocus
                maxLength={120}
                value={edit.title}
                onChange={(e) => rename({ ...edit, title: e.target.value })}
              />
              <button className="icon">
                <Check />
              </button>
            </form>
          ) : (
            <>
              <button className="openChat" onClick={() => select(c)}>
                {c.title}
                <small>
                  {shortDate(c.time)} · {c.messages.length} 条消息
                </small>
              </button>
              <Icon label="重命名" onClick={() => rename(c)}>
                <PenLine />
              </Icon>
              {del === c.id ? (
                <button
                  className="danger"
                  onClick={() => {
                    patch({ chats: lib.chats.filter((x) => x.id !== c.id) });
                    select(null);
                  }}
                >
                  确认删除
                </button>
              ) : (
                <Icon label="删除对话" onClick={() => setDel(c.id)}>
                  <Trash2 />
                </Icon>
              )}
            </>
          )}
        </div>
      ))}
    </div>
  );
}
export function Chat({ chat, close }) {
  const {
    state,
    lib,
    go,
    items,
    byId,
    invoke,
    change,
    editNote,
    patchChat,
    patch,
    busy,
    run,
    page,
    notice,
    collect,
  } = useApp();
  const { id, refs = [], error, partial, input = "", picker } = chat;
  const model = state.models.find((m) => m.id === state.active);
  const thread = lib.chats?.find((c) => c.id === id),
    messages = thread?.messages || [];
  const [history, showHistory] = useState(false);
  const inputRef = useRef(),
    log = useRef(),
    follow = useRef(true);
  useEffect(() => {
    if (log.current && follow.current)
      log.current.scrollTop = log.current.scrollHeight;
  }, [thread, partial, busy, history]);
  useEffect(() => {
    if (!mobile) inputRef.current?.focus();
  }, [id]);
  function select(c) {
    const current = byId.get(page.id);
    patchChat({
      id: c?.id,
      input: "",
      refs:
        !c && current && page.key === "read"
          ? [{ id: current.id, label: current.title, implicit: true }]
          : [],
      removed: null,
      error: null,
      partial: "",
      picker: false,
    });
    showHistory(false);
    follow.current = true;
  }
  function resolve(r) {
    if (r.quote) return r.label + "\n选段：" + r.quote;
    const x = byId.get(r.id);
    if (x) return x.title + "\n" + x.summary + "\n" + x.body;
    const n = lib.notes.find((n) => n.id === r.id);
    if (n) return n.text;
    if (r.id === "list:saved" || r.id.startsWith("topic:")) {
      const list = items.filter((x) =>
        r.id === "list:saved"
          ? lib.saved.includes(x.id)
          : x.topics.includes(r.label),
      );
      return list
        .slice(0, 50)
        .map((x) => x.title + " · " + x.summary)
        .join("\n");
    }
    throw Error("引用内容已失效，请移除 @" + r.label);
  }
  async function send() {
    if (!input.trim() || busy || !model) return;
    const sources = refs.map(({ id, label, quote }) => ({
      id,
      label,
      ...(quote ? { quote } : {}),
    }));
    const prompt = input.trim();
    patchChat({ error: null, partial: "", picker: false });
    follow.current = true;
    try {
      const { skip } = protection.scope({ items, library: lib });
      const localOnly =
        thread?.localOnly ||
        skip.has(thread?.id) ||
        sources.some(
          (r) =>
            skip.has(r.id) ||
            ((r.id === "list:saved" || r.id.startsWith("topic:")) &&
              items.some(
                (x) =>
                  skip.has(x.id) &&
                  (r.id === "list:saved"
                    ? lib.saved.includes(x.id)
                    : x.topics.includes(r.label)),
              )),
        );
      const context = sources.map(resolve);
      if (context.join("").length > 90000)
        throw Error("引用超过九万字，请减少引用或选择段落");
      const answer = await run({
        mode: "ask",
        input: prompt,
        context,
        previous: messages,
      });
      if (!answer) throw Error("未收到回复");
      const user = {
        role: "user",
        content: prompt,
        refs: sources.map((r) => r.label),
        sources,
      };
      const t = {
        ...(localOnly ? { localOnly: true } : {}),
        id: id || crypto.randomUUID(),
        title: thread?.title || prompt.slice(0, 50),
        time: Date.now(),
        messages: [...messages, user, { role: "assistant", content: answer }],
      };
      patch((l) => ({
        chats: [t, ...(l.chats || []).filter((c) => c.id !== t.id)],
      }));
      patchChat({ id: t.id, input: "", partial: "", error: null });
    } catch (e) {
      patchChat({ error: e.message, partial: "" });
    }
  }
  const working = busy === "chat";
  return (
    <aside className="chat" aria-label="AI 助手">
      <div className="row">
        <h2 title={thread?.title}>
          {history ? "对话历史" : thread?.title || "AI 对话"}
        </h2>
        <div className="actions">
          <Icon label="新对话" disabled={working} onClick={() => select(null)}>
            <Plus />
          </Icon>
          <Icon
            label="对话历史"
            disabled={working}
            onClick={() => showHistory(!history)}
          >
            <History />
          </Icon>
          <Icon label="收起提问" onClick={close}>
            <X />
          </Icon>
        </div>
      </div>
      {history ? (
        <HistoryList select={select} close={() => showHistory(false)} />
      ) : (
        <>
          <div
            className="log"
            ref={log}
            onScroll={(e) => {
              const t = e.currentTarget;
              follow.current =
                t.scrollHeight - t.scrollTop - t.clientHeight < 90;
            }}
          >
            {!thread && !working && (
              <div className="chatWelcome">
                <MessagesSquare />
                <h3>想了解什么？</h3>
                <p>
                  {refs.length
                    ? "已附上参考内容。点 × 移除，或用 @ 添加。"
                    : "直接提问，或用 @ 引用书架上的内容。"}
                </p>
                {model &&
                  ["用一个具体例子解释", "这件事还有哪些不同看法？"].map(
                    (t) => (
                      <button
                        key={t}
                        className="suggest"
                        onClick={() => {
                          patchChat({ input: t });
                          inputRef.current?.focus();
                        }}
                      >
                        {t}
                        <CornerDownLeft />
                      </button>
                    ),
                  )}
              </div>
            )}
            {!model && (
              <div className="hint">
                {!mobile && (
                  <>
                    <small>通过本机 Codex 使用自己的 ChatGPT 订阅。</small>
                    <Connect />
                  </>
                )}
                <button className="link" onClick={() => go("ai", "settings")}>
                  配置 AI 服务 <ArrowRight />
                </button>
              </div>
            )}
            {messages.map((m, i) => (
              <div className={m.role} key={i}>
                {m.refs?.length > 0 && (
                  <small>{m.refs.map((r) => "@" + r).join(" · ")}</small>
                )}
                <Rich>{m.content}</Rich>
                {m.role === "assistant" && (
                  <div className="actions">
                    <button
                      className="link"
                      onClick={() => {
                        const r = messages[i - 1]?.sources?.find((s) =>
                          byId.has(s.id),
                        );
                        editNote({
                          ref: r?.id,
                          quote: r?.quote,
                          text: m.content.slice(0, 100000),
                          ...(thread?.localOnly ? { localOnly: true } : {}),
                        });
                      }}
                    >
                      存为笔记
                    </button>
                    <Icon
                      label="复制回复"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(m.content);
                          notice("已复制");
                        } catch {
                          notice("请选择文本复制");
                        }
                      }}
                    >
                      <Copy />
                    </Icon>
                  </div>
                )}
              </div>
            ))}
            {working && (
              <>
                <div className="user">{input}</div>
                <div className="assistant" aria-live="polite">
                  {partial ? <Rich>{partial}</Rich> : <small>正在思考…</small>}
                </div>
              </>
            )}
            {error && (
              <div className="error">
                {error}{" "}
                <button onClick={send} className="link">
                  <RotateCcw />
                  重试
                </button>
              </div>
            )}
          </div>
          {thread && (
            <button
              className="link collectChat"
              disabled={!!busy}
              onClick={() =>
                collect({ type: "chat", title: thread.title, id: thread.id })
              }
            >
              <BookOpen />
              收录对话
            </button>
          )}
          <div className="askBox">
            {picker && (
              <References
                refs={refs}
                set={(refs) => patchChat({ refs })}
                close={() => {
                  patchChat({ picker: false });
                  inputRef.current?.focus();
                }}
              />
            )}
            {!!refs.length && (
              <div className="contextTokens">
                {refs.map((r) => (
                  <button
                    disabled={working}
                    key={r.id + !!r.quote}
                    aria-label={
                      "移除引用 " + (r.quote ? "选段 " : "") + r.label
                    }
                    title={r.quote || r.label}
                    onClick={() =>
                      patchChat({
                        refs: refs.filter((x) => x !== r),
                        removed: r.id,
                      })
                    }
                  >
                    <span>@{r.quote ? "选段 · " + r.quote : r.label}</span>
                    <X />
                  </button>
                ))}
              </div>
            )}
            <textarea
              ref={inputRef}
              disabled={working}
              placeholder="输入你的问题…"
              maxLength={30000}
              value={working ? "" : input}
              onChange={(e) => {
                const v = e.target.value;
                if (
                  v.endsWith("@") &&
                  v.length > input.length &&
                  !e.nativeEvent.isComposing
                )
                  patchChat({ input: v.slice(0, -1), picker: true });
                else patchChat({ input: v });
              }}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !mobile &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  send();
                }
              }}
            />
            <div className="row">
              <div className="actions">
                <Icon
                  label="添加引用"
                  disabled={working}
                  onClick={() => patchChat({ picker: !picker })}
                >
                  <AtSign />
                </Icon>
                {model && (
                  <select
                    aria-label="对话模型"
                    value={model.id + "|" + model.model}
                    disabled={working}
                    onChange={(e) => {
                      const [id, ...value] = e.target.value.split("|");
                      change("chooseModel", { id, model: value.join("|") });
                    }}
                  >
                    {state.models
                      .filter((m) => m.configured)
                      .flatMap((m) =>
                        (m.choices || [m.model]).map((v) => (
                          <option value={m.id + "|" + v} key={m.id + v}>
                            {v}
                          </option>
                        )),
                      )}
                  </select>
                )}
                <Effort model={model} disabled={working} />
              </div>
              {working ? (
                <Icon
                  className="send"
                  label="停止"
                  onClick={() => invoke("cancel")}
                >
                  <Square />
                </Icon>
              ) : (
                <Icon
                  className="send"
                  label="发送"
                  disabled={!!busy || !model || !input.trim()}
                  onClick={send}
                >
                  <ArrowUp />
                </Icon>
              )}
            </div>
          </div>
          <small className="disclaimer">
            发送问题、所选引用和最近 4 轮对话。AI 可能出错。
          </small>
        </>
      )}
    </aside>
  );
}
