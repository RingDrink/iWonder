import React, {
  useEffect,
  useState,
  useRef,
  useMemo,
  useLayoutEffect,
} from "react";
import { createRoot } from "react-dom/client";
import {
  Compass,
  Layers,
  Inbox as Tray,
  LibraryBig,
  Settings2,
  Search,
  FileText,
  FolderOpen,
  Cloud,
  CloudOff,
  Sun,
  Moon,
  PanelLeft,
  PanelRight,
  ArrowLeft,
  ArrowRight,
  MessageCircle,
} from "lucide-react";
import terms from "../desktop/terms.cjs";
import editorial from "../desktop/editorial.cjs";
import { C, Icon } from "./shared";
import { Discover, Topics, Library, SearchPage } from "./Pages";
import { Reader, NoteEditor, Peek } from "./Reader";
import { Settings, Inbox, ImportPreview } from "./Manage";
import "./style.css";
import "./beta.css";
import { Chat, CollectDialog } from "./Chat";
import { Dictionary } from "./Words";
import { Vault } from "./Shelf";
import { mobile } from "./portable";
import { Feeds } from "./Feeds";
const tabs = [
  ["discover", "发现", Compass],
  ["topics", "专题", Layers],
  ["inbox", "收件箱", Tray],
  ["library", "书架", LibraryBig],
];
import { offline, asset, localBridge } from "./portable";
let api;
function stored(key, fallback = "") {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}
function App() {
  const [state, setState] = useState(null),
    [stack, setStack] = useState([{ key: "discover" }]),
    [pop, setPop] = useState(null),
    [draft, setDraft] = useState(null),
    [preview, setPreview] = useState(null),
    [chat, setChat] = useState(null),
    [collect, setCollect] = useState(null),
    [word, setWord] = useState(null),
    [redo, setRedo] = useState([]),
    [loading, setLoading] = useState(false),
    [busy, setBusy] = useState(""),
    [message, setMessage] = useState(""),
    [fatal, setFatal] = useState(""),
    [collapsed, setCollapsed] = useState(() => stored("iw-left") === "closed");
  const [width, setWidth] = useState(
      () => Number(stored("iw-right-width")) || 385,
    ),
    [left, setLeft] = useState(() => Number(stored("iw-left-width")) || 217);
  const scroll = useRef(),
    latest = useRef(null),
    timer = useRef(),
    request = useRef(null),
    ticket = useRef(0);
  const [system, setSystem] = useState(
    () =>
      api?.systemDark?.() ?? matchMedia("(prefers-color-scheme: dark)").matches,
  );
  const page = stack.at(-1);
  const catalog = useMemo(
    () => terms.linkNews(state?.items || []),
    [state?.items],
  );
  // Keep the complete lookup for notes, bookmarks and previously saved links.
  const items = useMemo(
    () => catalog.filter(editorial.recommendable),
    [catalog],
  );
  const lib = state?.library;
  const dark = lib?.theme === "night" || (lib?.theme === "auto" && system);
  const byId = useMemo(() => new Map(catalog.map((x) => [x.id, x])), [catalog]);
  const topics = useMemo(
    () => [...new Set(items.flatMap((x) => x.topics))],
    [items],
  );
  const x = page.key === "read" ? byId.get(page.id) : null;
  function notice(text) {
    clearTimeout(timer.current);
    setMessage(text);
    timer.current = setTimeout(() => setMessage(""), 2800);
  }
  async function invoke(name, arg, onError = notice) {
    try {
      return await api.call(name, arg);
    } catch (e) {
      onError(e.message);
      return null;
    }
  }
  async function refresh() {
    const n = ++ticket.current;
    try {
      const data = await api.call("state");
      if (n === ticket.current) {
        latest.current = data.library;
        setState(data);
        setFatal("");
      }
    } catch (e) {
      setFatal(e.message);
    }
  }
  async function change(name, arg) {
    if ((await invoke(name, arg)) === null) return false;
    await refresh();
    return true;
  }
  const needsCatalog = state?.models?.some(
    (m) => m.id === "codex" && m.needsCatalog,
  );
  const showModels = chat?.show || page.key === "settings";
  useEffect(() => {
    if (needsCatalog && showModels) change("listModels", "codex");
  }, [needsCatalog, showModels]);
  function patch(fields) {
    if (typeof fields === "function") fields = fields(latest.current);
    const next = { ...latest.current, ...fields };
    latest.current = next;
    ticket.current++;
    setState((s) => ({ ...s, library: next }));
    api
      .call("save", offline ? next : fields)
      .catch((e) => setFatal("保存失败，请导出尚未保存的文字。" + e.message));
  }
  useEffect(() => {
    if (!api) {
      setFatal("请从 iWonder 桌面应用启动。");
      return;
    }
    refresh();
    const media = matchMedia("(prefers-color-scheme: dark)"),
      sync = () => setSystem(api.systemDark?.() ?? media.matches);
    window.addEventListener("iwonder-system-theme", sync);
    media.addEventListener("change", sync);
    const offDelta = api.delta?.((part) => {
      if (request.current === "chat")
        setChat((c) =>
          c ? { ...c, partial: (c.partial || "") + part } : null,
        );
    });
    const off = api.listen((msg) => {
      if (msg === "已存入收件箱") setStack([{ key: "inbox" }]);
      refresh();
      if (msg === "reading-ready") return;
      notice(msg || "Agent 已更新阅读内容");
    });
    return () => {
      off();
      offDelta?.();
      media.removeEventListener("change", sync);
      window.removeEventListener("iwonder-system-theme", sync);
    };
  }, []);
  useEffect(() => {
    if (mobile && lib)
      invoke("appearance", { dark, automatic: lib.theme === "auto" });
    else if (state?.platform && !mobile) invoke("appearance", dark);
  }, [dark, state?.platform, lib?.theme]);
  useEffect(() => {
    try {
      localStorage.setItem("iw-left", collapsed ? "closed" : "expanded");
      localStorage.setItem("iw-right-width", String(width));
      localStorage.setItem("iw-left-width", String(left));
    } catch {}
  }, [collapsed, width, left]);
  function resize(e, target) {
    e.currentTarget.setPointerCapture(e.pointerId);
    const start = e.clientX,
      initial = target === "left" ? left : width;
    e.currentTarget.onpointermove = (event) => {
      const delta = event.clientX - start;
      if (target === "left")
        setLeft(Math.max(172, Math.min(310, initial + delta)));
      else
        setWidth(Math.max(308, Math.min(innerWidth * 0.48, initial - delta)));
    };
    e.currentTarget.onlostpointercapture = (event) => {
      event.currentTarget.onpointermove = null;
    };
  }
  async function reload() {
    if (loading || offline) return;
    setLoading(true);
    try {
      const result = await invoke("reload");
      await refresh();
      if (result)
        notice(
          (result.count ? "新增 " + result.count + " 条" : "已是最新内容") +
            (result.errors?.length ? " · " + result.errors[0] : "") +
            (result.expired ? " · 清理 " + result.expired + " 条过期内容" : ""),
        );
    } finally {
      setLoading(false);
    }
  }
  function reset() {
    setMessage("");
    setPop(null);
    if (innerWidth <= 900) setChat((c) => (c ? { ...c, show: false } : null));
    window.getSelection()?.removeAllRanges();
  }
  function go(id, key = "read", root = false, quote = "", justAdded = false) {
    setRedo([]);
    const previousTop = scroll.current?.scrollTop || 0;
    if (x)
      patch({
        positions: { ...latest.current.positions, [x.id]: previousTop },
      });
    if (key === "read") {
      if (!byId.has(id) && !justAdded) return;
      patch({
        history: [id, ...latest.current.history.filter((k) => k !== id)],
      });
    }
    if (key === "inbox") refresh();
    reset();
    const newPage = {
      key,
      id,
      top: key === "read" && !quote ? latest.current.positions?.[id] || 0 : 0,
      quote,
    };
    const current = { ...page, quote: "", top: scroll.current?.scrollTop || 0 };
    setStack(root ? [newPage] : [...stack.slice(0, -1), current, newPage]);
  }
  function update(fields) {
    setStack((s) =>
      s.at(-1).key === page.key && s.at(-1).id === page.id
        ? [...s.slice(0, -1), { ...s.at(-1), ...fields }]
        : s,
    );
  }
  function back() {
    if (x)
      patch({
        positions: {
          ...latest.current.positions,
          [x.id]: scroll.current?.scrollTop || 0,
        },
      });
    setRedo((r) => [...r, { ...page, top: scroll.current?.scrollTop || 0 }]);
    reset();
    if (stack.length > 1) setStack(stack.slice(0, -1));
    else setStack([{ key: "discover" }]);
  }
  function forward() {
    if (!redo.length) return;
    reset();
    setStack([
      ...stack.slice(0, -1),
      { ...page, top: scroll.current?.scrollTop || 0 },
      redo.at(-1),
    ]);
    setRedo(redo.slice(0, -1));
  }
  useLayoutEffect(() => {
    if (scroll.current) {
      scroll.current.scrollTop = page.top || 0;
      scroll.current.focus({ preventScroll: true });
    }
  }, [page.key, page.id, stack.length]);
  useLayoutEffect(() => {
    if (!mobile) return;
    window.iWonderBack = () => {
      if (document.querySelector("dialog[open]")) {
        document
          .querySelector("dialog[open]")
          .dispatchEvent(new Event("cancel", { cancelable: true }));
        return true;
      }
      if (pop) {
        closePop();
        return true;
      }
      if (chat?.show) {
        patchChat({ show: false });
        return true;
      }
      if (stack.length > 1) {
        back();
        return true;
      }
      if (page.key !== "discover") {
        go(null, "discover", true);
        return true;
      }
      return false;
    };
    return () => {
      delete window.iWonderBack;
    };
  });
  useEffect(() => {
    if (!x || !scroll.current) return;
    const el = scroll.current,
      key = x.id;
    let timer,
      touched = false;
    const save = () => {
      if (!touched || !latest.current) return;
      clearTimeout(timer);
      touched = false;
      const pos = Math.max(0, Math.round(el.scrollTop));
      if (latest.current.positions?.[key] !== pos)
        patch({ positions: { ...latest.current.positions, [key]: pos } });
    };
    const mark = () => {
      touched = true;
      clearTimeout(timer);
      timer = setTimeout(save, 550);
    };
    el.addEventListener("scroll", mark, { passive: true });
    window.addEventListener("pagehide", save);
    return () => {
      el.removeEventListener("scroll", mark);
      window.removeEventListener("pagehide", save);
      clearTimeout(timer);
    };
  }, [x?.id]);
  function closePop() {
    pop?.anchor.focus({ preventScroll: true });
    setPop(null);
  }
  useEffect(() => {
    function keys(e) {
      if (
        !state ||
        draft ||
        preview ||
        word ||
        collect ||
        document.querySelector("dialog[open]")
      )
        return;
      if (!offline && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        toggleAI();
        return;
      }
      if (e.altKey && e.key === "ArrowRight") {
        e.preventDefault();
        forward();
        return;
      }
      if (e.key === "Escape") {
        if (pop) closePop();
        else if (chat?.picker) patchChat({ picker: false });
        else if (chat?.show) setChat({ ...chat, show: false });
        else if (window.getSelection()?.toString())
          window.getSelection().removeAllRanges();
        else if (stack.length > 1) back();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (page.key !== "search") go(null, "search");
        else scroll.current.querySelector("input")?.focus();
      }
      if (e.altKey && e.key === "ArrowLeft") {
        e.preventDefault();
        back();
      }
    }
    document.addEventListener("keydown", keys);
    return () => document.removeEventListener("keydown", keys);
  });
  function editNote(n) {
    setMessage("");
    const next = { id: crypto.randomUUID(), ...n };
    if (n.text && !n.time)
      patch({
        notes: [{ ...next, time: Date.now() }, ...latest.current.notes],
      });
    setDraft(next);
  }
  async function saveFile(what) {
    if (await invoke(what)) notice("已导出");
  }
  async function read(name) {
    if (busy || preview) return notice("请先完成正在处理的内容");
    const plan = await invoke("readFile", name);
    if (plan) setPreview(plan);
  }
  async function accept() {
    if (!(await change("import", preview.pendingId))) return;
    if (preview.task) {
      const done = preview.items[0].id;
      patch({
        inbox: latest.current.inbox.map((t) =>
          t.id === preview.task ? { ...t, done } : t,
        ),
      });
    }
    setPreview(null);
    if (preview.backup) {
      setChat(null);
      setRedo([]);
      setPop(null);
    }
    if (preview.term || preview.subject) {
      const id = preview.items[0].id;
      patch({
        history: [id, ...latest.current.history.filter((k) => k !== id)],
      });
      setStack([{ key: "discover" }, { key: "read", id }]);
    } else {
      setStack([{ key: "discover" }]);
      scroll.current.scrollTop = 0;
    }
    notice(preview.backup ? "备份已恢复" : "已收录到阅读空间");
  }
  async function run(arg, id = "chat") {
    if (request.current) throw Error("已有请求正在进行");
    request.current = id;
    setBusy(id);
    try {
      return await api.call("run", arg);
    } finally {
      request.current = null;
      setBusy("");
    }
  }
  async function generate(t) {
    try {
      const plan = await run(
        {
          mode: "generate",
          input: t.input,
          keep: lib.prefs?.keepByType?.source ?? lib.prefs?.keep ?? true,
        },
        t.id,
      );
      setPreview({ ...plan, task: t.id });
    } catch (e) {
      notice(e.message);
    }
  }
  async function explain(term) {
    try {
      const plan = await run({ mode: "concept", input: term }, "concept");
      setPreview({ ...plan, term });
    } catch (e) {
      notice(e.message);
    }
  }
  function ask(item, quote, input, fromBar = false) {
    setPop(null);
    setChat((c) => {
      const existing = c?.refs || [];
      if (busy === "chat") return { ...c, show: true };
      if (!item)
        return { ...c, show: true, picker: false, ...(input ? { input } : {}) };
      if (fromBar && (c?.input?.trim() || c?.removed === item.id))
        return { ...c, show: true };
      const source = {
        id: item.id,
        label: item.title,
        implicit: !quote,
        ...(quote ? { quote } : {}),
      };
      const refs = existing.filter(
        (r) => !r.implicit && !(r.id === item.id && !!r.quote === !!quote),
      );
      if (!refs.some((r) => r.id === source.id && r.quote === source.quote))
        refs.push(source);
      return {
        ...c,
        show: true,
        refs,
        removed: null,
        ...(input ? { input } : {}),
        picker: false,
      };
    });
    window.getSelection()?.removeAllRanges();
  }
  function toggleAI() {
    if (chat?.show) patchChat({ show: false });
    else ask(x, null, null, true);
  }
  useEffect(() => {
    setChat((c) => {
      if (!c || c.input?.trim() || busy === "chat") return c;
      const refs = c.refs?.filter((r) => !r.implicit || r.id === x?.id) || [];
      if (
        c.show &&
        x &&
        c.removed !== x.id &&
        !refs.some((r) => r.id === x.id) &&
        !c.id
      )
        refs.push({ id: x.id, label: x.title, implicit: true });
      return { ...c, refs, removed: c.removed === x?.id ? c.removed : null };
    });
  }, [page.key, page.id]);
  function patchChat(d) {
    setChat((c) => (c ? { ...c, ...d } : null));
  }
  if (!state) return <div className="empty">{fatal || "正在打开书架…"}</div>;
  const ctx = {
    message: fatal || message,
    previewPlan: setPreview,
    collect: (it) => {
      setMessage("");
      setCollect(it);
    },
    lookup: (it) => {
      setMessage("");
      setWord(it);
    },
    reload,
    loading,
    stack,
    latest,
    jump: (i) => {
      reset();
      setStack(stack.slice(0, i + 1));
      setRedo([]);
    },
    state,
    lib,
    items,
    byId,
    topics,
    page,
    go,
    update,
    back,
    patch,
    peek: (x, source, anchor, choices) =>
      setPop({ x, source, anchor, choices }),
    ask,
    editNote,
    patchChat,
    invoke,
    run,
    busy,
    change,
    read,
    saveFile,
    refresh,
    notice,
    generate,
    explain,
    select: async (items) => {
      if (busy) return notice("请先完成整理");
      const result = await invoke("select", items);
      if (result) setPreview(result);
    },
  };
  const Page = {
    discover: Discover,
    topics: Topics,
    inbox: Inbox,
    library: Library,
    settings: Settings,
    search: SearchPage,
    feeds: Feeds,
    vault: Vault,
  }[page.key];
  const unread =
    lib.inbox.filter((t) => !t.done).length + (state.queue?.length || 0);
  return (
    <C.Provider value={ctx}>
      <div
        className={
          "app " +
          (state.platform || "web") +
          " " +
          (dark ? "dark " : "") +
          (collapsed ? "collapsed " : "") +
          (chat?.show ? "chatting" : "")
        }
        style={{ "--pane": width + "px", "--railwidth": left + "px" }}
      >
        <div className="windowBar">
          <Icon label="切换导航栏" onClick={() => setCollapsed(!collapsed)}>
            <PanelLeft />
          </Icon>
          <Icon label="后退" disabled={stack.length < 2} onClick={back}>
            <ArrowLeft />
          </Icon>
          <Icon label="前进" disabled={!redo.length} onClick={forward}>
            <ArrowRight />
          </Icon>
          <button
            className="omni"
            onClick={() => go(null, "search")}
            aria-label="搜索内容"
          >
            <Search />
            <span>{x?.title || "搜索 iWonder"}</span>
          </button>
          <span className="dragSpace" />
          {!offline && (
            <button
              className={"soft aiBtn " + (chat?.show ? "open" : "")}
              title="Ctrl / ⌘ J"
              aria-label="AI 对话"
              aria-pressed={!!chat?.show}
              onClick={toggleAI}
            >
              <MessageCircle />
              AI <PanelRight />
            </button>
          )}
        </div>
        <nav>
          <button className="brand" onClick={() => go(null, "discover", true)}>
            <img src={asset("./icon.png")} alt="" />
            <b>iWonder</b>
          </button>
          <button
            className="searchBtn"
            title="搜索"
            onClick={() => go(null, "search")}
          >
            <Search />
            <span>搜索</span>
            <kbd>⌘ / Ctrl K</kbd>
          </button>
          {tabs
            .filter(([k]) => !offline || k !== "inbox")
            .map(([key, label, Symbol]) => (
              <button
                className={"navItem " + key}
                aria-current={stack[0].key === key ? "page" : undefined}
                key={key}
                title={label}
                onClick={() => go(null, key, true)}
              >
                <Symbol />
                <span>{label}</span>
                {key === "inbox" && !!unread && <b>{unread}</b>}
              </button>
            ))}
          <div className="railExtras">
            {!offline && !mobile && (
              <button
                className="navItem"
                aria-label="本地资料库"
                onClick={() => go(null, "vault")}
              >
                <FolderOpen />
                <span>{state.vault ? "我的资料库" : "连接资料库"}</span>
              </button>
            )}
            {!!lib.history.length && (
              <div className="railSection">
                <small>最近阅读</small>
                {lib.history
                  .slice(0, 5)
                  .map((k) => byId.get(k))
                  .filter(Boolean)
                  .map((r) => (
                    <button
                      key={r.id}
                      title={r.title}
                      aria-label={"继续阅读 " + r.title}
                      onClick={() => go(r.id)}
                    >
                      <FileText />
                      <span>{r.title}</span>
                    </button>
                  ))}
              </div>
            )}
            {!!lib.interests.length && (
              <div className="railSection">
                <small>关注专题</small>
                {lib.interests.slice(0, 6).map((t) => (
                  <button key={t} onClick={() => go(t, "topics")}>
                    <Layers />
                    <span>{t}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            className="navItem settings"
            title="设置"
            aria-current={stack[0].key === "settings" ? "page" : undefined}
            onClick={() => go(null, "settings", true)}
          >
            <Settings2 />
            <span>设置</span>
          </button>
          <div className="navFoot">
            {state.cloud ? (
              <button
                className="cloudIndicator"
                title={state.cloud.issue || "管理同步空间"}
                onClick={() => go("cloud", "settings")}
              >
                {state.cloud.issue ? <CloudOff /> : <Cloud />}
                <span>
                  {state.cloud.issue
                    ? "同步异常"
                    : state.cloud.last
                      ? "已连接"
                      : "正在连接"}
                </span>
              </button>
            ) : (
              <em>{offline ? "离线阅读" : "Stay curious."}</em>
            )}
            <Icon
              label={dark ? "切换浅色" : "切换深色"}
              onClick={() => patch({ theme: dark ? "day" : "night" })}
            >
              {dark ? <Sun /> : <Moon />}
            </Icon>
          </div>
        </nav>
        {!collapsed && (
          <div
            className="splitter side"
            onPointerDown={(e) => resize(e, "left")}
            onDoubleClick={() => setLeft(217)}
          />
        )}
        <main ref={scroll} tabIndex={-1}>
          <div key={page.key + page.id} className={"content " + page.key}>
            {x ? (
              <Reader key={x.id} x={x} />
            ) : Page ? (
              <Page />
            ) : (
              <div className="empty">
                这篇内容已不在书架上。
                <button
                  className="link"
                  onClick={() => go(null, "discover", true)}
                >
                  回到发现
                </button>
              </div>
            )}
          </div>
        </main>
        {chat?.show && (
          <>
            <div
              className="splitter"
              onPointerDown={(e) => resize(e, "right")}
              onDoubleClick={() => setWidth(385)}
            />
            <Chat chat={chat} close={() => patchChat({ show: false })} />
          </>
        )}
        {word && <Dictionary word={word} close={() => setWord(null)} />}
        {collect && (
          <CollectDialog item={collect} close={() => setCollect(null)} />
        )}

        {pop && <Peek value={pop} close={closePop} />}
        {draft && <NoteEditor draft={draft} close={() => setDraft(null)} />}
        {preview && (
          <ImportPreview
            data={preview}
            close={() => setPreview(null)}
            accept={accept}
          />
        )}
        {(message || fatal) && (
          <div className="toast" role="status">
            {fatal || message}
          </div>
        )}
      </div>
    </C.Provider>
  );
}
export function mount(bridge) {
  api = bridge;
  createRoot(document.getElementById("root")).render(<App />);
}
if (!mobile) mount(offline ? localBridge() : window.iw);
