import { useCover } from "./covers";
import React, {
  useContext,
  createContext,
  useState,
  useRef,
  useEffect,
} from "react";
import {
  Bookmark,
  Ellipsis,
  EyeOff,
  BookOpen,
  X,
  ChevronLeft,
  Check,
  Search,
  Sun,
  StickyNote,
} from "lucide-react";
export const C = createContext(null);
export const useApp = () => useContext(C);
export const dateText = (d) => d?.replaceAll("-", ".") || "";
export const shortDate = (t) =>
  new Date(t).toLocaleDateString("zh-CN", { month: "long", day: "numeric" });
import { offline } from "./portable";
export function Icon({ label, children, ...props }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...props}
      className={"icon " + (props.className || "")}
    >
      {children}
    </button>
  );
}
export function Save({ x }) {
  const { lib, patch } = useApp();
  const on = lib.saved.includes(x.id);
  return (
    <Icon
      className={on ? "chosen" : ""}
      label={on ? "取消收藏" : "收藏"}
      onClick={() =>
        patch({
          saved: on
            ? lib.saved.filter((k) => k !== x.id)
            : [x.id, ...lib.saved],
        })
      }
    >
      <Bookmark fill={on ? "currentColor" : "none"} />
    </Icon>
  );
}
export function Modal({ title, children, close, wide = false, finishLabel }) {
  const ref = useRef(null);
  const { message } = useApp();
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={(wide ? "wide" : "") + (finishLabel ? " editorDialog" : "")}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <section className="dialogContent">
        <div className="row">
          <h2>{title}</h2>
          {finishLabel ? (
            <button className="primary" onClick={close}>
              {finishLabel}
            </button>
          ) : (
            <Icon label="关闭" onClick={close}>
              <X />
            </Icon>
          )}
        </div>
        {message && <small role="status">{message}</small>}
        {children}
      </section>
    </dialog>
  );
}
export function Empty({ children }) {
  return (
    <div className="empty">
      <Sun size={26} />
      {children}
    </div>
  );
}
export function Segments({ values, value, change }) {
  return (
    <div className="segments">
      {values.map((v) => (
        <button key={v} aria-pressed={value === v} onClick={() => change(v)}>
          {v}
        </button>
      ))}
    </div>
  );
}
export function Marked(props) {
  return markText(props, useApp());
}
export function markText({ text, x, used = new Set() }, { byId, peek, lib }) {
  if (!lib.marks || !x?.links?.length) return text;
  const tokens = new Map();
  for (const id of x.links) {
    const t = byId.get(id);
    if (t)
      for (const alias of [t.title, t.english, ...(t.aliases || [])].filter(
        Boolean,
      )) {
        const name = alias.toLowerCase();
        if (!tokens.has(name)) tokens.set(name, new Map());
        tokens.get(name).set(id, t);
      }
  }
  const terms = [...tokens.keys()].sort((a, b) => b.length - a.length);
  if (!terms.length) return text;
  const parts = [],
    lower = text.toLowerCase();
  let pos = 0;
  while (pos < text.length) {
    let nearest = text.length,
      match = "";
    for (const name of terms) {
      if (used.has(name)) continue;
      let i = lower.indexOf(name, pos);
      while (
        i >= 0 &&
        ((/^[a-z]/.test(name) && /[a-z]/.test(lower[i - 1] || "")) ||
          (/[a-z]$/.test(name) && /[a-z]/.test(lower[i + name.length] || "")))
      )
        i = lower.indexOf(name, i + 1);
      if (i >= 0 && i < nearest) {
        nearest = i;
        match = name;
      }
    }
    parts.push(text.slice(pos, nearest));
    if (!match) break;
    used.add(match);
    const choices = [...tokens.get(match).values()];
    parts.push(
      <button
        className={match.length <= 8 ? "term compact" : "term"}
        key={nearest}
        onClick={(e) => {
          if (!window.getSelection().toString())
            peek(choices[0], x, e.currentTarget, choices);
        }}
      >
        {text.slice(nearest, nearest + match.length)}
      </button>,
    );
    pos = nearest + match.length;
  }
  return parts;
}
export function Meta({ x }) {
  const detail = React.useMemo(() => {
    if (!x.reading)
      return x.id?.startsWith("feed-") && x.body?.length < 600
        ? "订阅摘要"
        : "";
    if (/介绍|摘要/.test(x.reading.format)) return x.reading.format;
    if (x.body.length < 260) return "";
    const text = x.translation || x.body;
    const minutes = Math.ceil(
      (text.match(/[\u3400-\u9fff]/g)?.length || 0) / 400 +
        (text.match(/[a-z]+/gi)?.length || 0) / 220,
    );
    return [x.translation && "中英对照", minutes && "约 " + minutes + " 分钟"]
      .filter(Boolean)
      .join(" · ");
  }, [x]);
  return (
    <div className="meta">
      {x.source && <span>{x.source}</span>}
      {x.date && <time>{dateText(x.date)}</time>}
      {x.english && <span>{x.english}</span>}
      {detail && <span>{detail}</span>}
    </div>
  );
}
export function FeedMenu({ x }) {
  const { page, patch, lib, notice, collect } = useApp();
  const [open, setOpen] = useState(false);
  if (offline || page.key !== "discover") return null;
  return (
    <>
      <Icon label={"管理 " + x.title} onClick={() => setOpen(true)}>
        <Ellipsis />
      </Icon>
      {open && (
        <Modal title="信息流选项" close={() => setOpen(false)}>
          <p>{x.title}</p>
          <button
            className="file"
            onClick={() => {
              setOpen(false);
              collect({
                type: x.id.startsWith("feed-") ? "source" : x.kind,
                id: x.id,
                title: x.title,
              });
            }}
          >
            <BookOpen />
            收录到书架
          </button>
          <button
            className="file"
            onClick={() => {
              patch({ hidden: [...new Set([...(lib.hidden || []), x.id])] });
              setOpen(false);
              notice("已隐藏，可从设置的阅读页恢复");
            }}
          >
            <EyeOff />
            隐藏这条
          </button>
          {x.source && (
            <button
              className="file"
              onClick={() => {
                patch({
                  muted: [...new Set([...(lib.muted || []), x.source])],
                });
                setOpen(false);
                notice("已隐藏此来源，可从设置的阅读页恢复");
              }}
            >
              隐藏来源 · {x.source}
            </button>
          )}
        </Modal>
      )}
    </>
  );
}
export function Row({ x }) {
  const cover = useCover(x, true);
  const { go, lib, page } = useApp();
  return (
    <article
      className={"story " + (x.kind === "concept" ? "mini" : "")}
      onClick={(e) => {
        if (
          !e.target.closest("button,dialog,a") &&
          !window.getSelection()?.toString()
        )
          go(x.id);
      }}
    >
      {cover && (
        <button
          tabIndex={-1}
          aria-hidden="true"
          className="thumb"
          onClick={() => go(x.id)}
        >
          <img src={cover.src} title={cover.label} alt="" />
        </button>
      )}
      <div className="storyText">
        <div className="tag">
          {x.aiPick && "AI 精选 · "}
          {{
            concept: "概念 · ",
            topic: "专题 · ",
            source: "原文 · ",
            article: "文章 · ",
            timeline: "时间线 · ",
          }[x.kind] || ""}
          {x.topics.join("  /  ")}
          {lib.history.includes(x.id) && (
            <small>
              <Check size={13} />
              已读
            </small>
          )}
        </div>
        <h3>
          <button onClick={() => go(x.id)}>{x.title}</button>
        </h3>
        {page.q?.trim() &&
          x.reading?.originalTitle !== x.title &&
          x.reading?.originalTitle
            ?.toLowerCase()
            .includes(page.q.trim().toLowerCase()) && (
            <small>{x.reading.originalTitle}</small>
          )}
        <p>
          <Marked text={x.summary} x={x} />
        </p>
        {x.update && <small className="update">进展 · {x.update}</small>}
        <Meta x={x} />
      </div>
      <div className="storyOptions">
        <Save x={x} />
        <FeedMenu x={x} />
      </div>
    </article>
  );
}
export function Rows({ items, empty = "这里还没有内容", divider }) {
  const { page, update } = useApp();
  const [extra, setExtra] = useState(25);
  const limit = page.key === "discover" ? page.visible || 25 : extra;
  const more = useRef();
  function setLimit(n) {
    if (page.key === "discover") update({ visible: n });
    else setExtra(n);
  }
  useEffect(() => {
    if (!more.current || !window.IntersectionObserver) return;
    const observer = new IntersectionObserver(
      (rows) => {
        if (rows.some((r) => r.isIntersecting)) setLimit(limit + 25);
      },
      { root: more.current.closest("main"), rootMargin: "450px" },
    );
    observer.observe(more.current);
    return () => observer.disconnect();
  }, [limit, items.length, page.key]);
  return items.length ? (
    <>
      {items.slice(0, limit).map((x, i) => (
        <React.Fragment key={x.id}>
          {i === divider && (
            <div className="sectionTitle row">
              <h2>继续浏览</h2>
              <small>更多来源与进展</small>
            </div>
          )}
          <Row x={x} />
        </React.Fragment>
      ))}
      {limit < items.length && (
        <button
          ref={more}
          className="soft"
          onClick={() => setLimit(limit + 25)}
        >
          显示更多
        </button>
      )}
    </>
  ) : (
    <Empty>{empty}</Empty>
  );
}
export function Find({
  value,
  set,
  placeholder = "搜索文章、概念和笔记",
  focus,
}) {
  return (
    <label className="find">
      <Search />
      <input
        type="search"
        aria-label="搜索"
        placeholder={placeholder}
        autoFocus={focus}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
    </label>
  );
}
export function Head({ title, sub, children }) {
  return (
    <header className="row head">
      <div>
        <h1>{title}</h1>
        {sub && <div className="muted">{sub}</div>}
      </div>
      {children}
    </header>
  );
}
export function Back() {
  const { back } = useApp();
  return (
    <button className="link" onClick={back}>
      <ChevronLeft />
      返回
    </button>
  );
}
export function NoteList({ notes }) {
  const { byId, editNote } = useApp();
  return notes.length ? (
    notes.map((n) => (
      <button className="noteLine" key={n.id} onClick={() => editNote(n)}>
        <span className="tag">
          <StickyNote />
          {byId.get(n.ref)?.title || n.topic || "随手记"} · {shortDate(n.time)}
        </span>
        {n.quote && <blockquote>{n.quote}</blockquote>}
        <p>{n.text || "空白笔记"}</p>
      </button>
    ))
  ) : (
    <Empty>还没有笔记。阅读时选中文字，就可以记下想法。</Empty>
  );
}
