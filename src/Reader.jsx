import { useCover } from "./covers";
import React, { useEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import { Blocks, Crumbs, Relations } from "./Blocks";
import { BookOpen, Languages } from "lucide-react";
import {
  ArrowUpRight,
  ArrowRight,
  StickyNote,
  MessagesSquare,
  X,
  Quote,
  AArrowUp,
  AArrowDown,
} from "lucide-react";
import {
  useApp,
  markText,
  Meta,
  Save,
  Back,
  Rows,
  Icon,
  Modal,
  NoteList,
  Segments,
  dateText,
} from "./shared";
import { offline, mobile } from "./portable";
function VaultPicture({ owner, src, alt }) {
  const { invoke, state } = useApp();
  const [url, setURL] = useState(null);
  const root = state.vault?.root;
  useEffect(() => {
    let live = true;
    setURL(null);
    if (root && owner && src && !/^[a-z]+:|^\/\//i.test(src))
      invoke("vaultAttachment", { id: owner, src }).then((value) => {
        if (live) setURL(value);
      });
    return () => {
      live = false;
    };
  }, [root, owner, src]);
  return url ? (
    <img
      src={url}
      className="docPicture"
      loading="lazy"
      alt={alt || "资料库插图"}
    />
  ) : (
    <span className="muted">{alt || "插图未加载"}</span>
  );
}
export function Rich({ children, item }) {
  const { invoke, go, byId, state } = useApp();
  function targetOf(href) {
    if (!item?.refs?.length || !href || /^[a-z]+:/i.test(href)) return;
    if (href.startsWith("#iw-"))
      return item.refs.find((k) => k === href.slice(4));
    let name = href.split("#")[0];
    try {
      name = decodeURIComponent(name);
    } catch {
      return;
    }
    const relative = state.vault?.paths?.[item.id];
    if (relative)
      try {
        const path = decodeURIComponent(
          new URL(name, "https://local.test/" + encodeURI(relative)).pathname,
        ).slice(1);
        const exact = item.refs.find((id) => state.vault.paths[id] === path);
        if (exact) return exact;
      } catch {
        return;
      }
    const title = name.split("/").at(-1).replace(/\.md$/i, "");
    const options = item.refs.filter((id) => {
      const t = byId.get(id);
      return (
        t &&
        [
          t.title,
          ...(t.aliases || []),
          state.vault?.paths?.[id]?.split("/").at(-1)?.replace(/\.md$/i, ""),
        ].includes(title)
      );
    });
    return options.length === 1 ? options[0] : undefined;
  }
  const text = item
    ? children
        .replace(
          /!\[\[([^\]|#]+\.(?:png|webp|jpe?g))(?:\|[^\]]*)?\]\]/gi,
          (_, name) =>
            "![](" +
            encodeURI(name).replaceAll("(", "%28").replaceAll(")", "%29") +
            ")",
        )
        .replace(
          /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g,
          (_, name, label) => {
            const target = targetOf(name);
            return target
              ? "[" + (label || name) + "](#iw-" + target + ")"
              : label || name;
          },
        )
    : children;
  return (
    <Markdown
      skipHtml
      remarkPlugins={[remarkGfm, remarkMath]}
      rehypePlugins={[
        [
          rehypeKatex,
          { trust: false, strict: "ignore", maxExpand: 400, maxSize: 12 },
        ],
      ]}
      components={{
        img: ({ src, alt }) =>
          item && state.vault?.paths?.[item.id] ? (
            <VaultPicture owner={item.id} src={src} alt={alt} />
          ) : alt ? (
            <span>{alt}</span>
          ) : null,
        a: ({ children, href }) => {
          const target = targetOf(href);
          return target ? (
            <button className="term" onClick={() => go(target)}>
              {children}
            </button>
          ) : /^https?:\/\//i.test(href) ? (
            <button
              className="term"
              title={href}
              onClick={() => invoke("external", href)}
            >
              {children}
            </button>
          ) : (
            <span>{children}</span>
          );
        },
      }}
    >
      {text}
    </Markdown>
  );
}
function Purchasing() {
  const [rate, setRate] = useState(3),
    [cost, setCost] = useState(5);
  const real = (100 * (100 + rate)) / (100 + cost);
  return (
    <section className="example">
      <h3>一年以后，100 元还能买多少？</h3>
      {[
        [rate, setRate, "存款利率"],
        [cost, setCost, "物价涨幅"],
      ].map(([n, updateValue, label]) => (
        <label key={label}>
          {label}
          <input
            type="range"
            min={-2}
            max={12}
            step={0.5}
            value={n}
            onChange={(e) => updateValue(+e.target.value)}
          />
          <b>{n}%</b>
        </label>
      ))}
      <div className="bar">
        <div style={{ width: real / 1.16 + "%" }} />
      </div>
      <span>
        按今天的价格，能买到价值 <strong>{real.toFixed(2)} 元</strong> 的商品。
      </span>
    </section>
  );
}
function Entangle() {
  const [bits, setBits] = useState("00101");
  return (
    <section className="example">
      <h3>试着发送 10110</h3>
      <p>同一方向测量，假设两边结果总相反。</p>
      <div className="bits">
        地球读数 <b>{bits}</b>
      </div>
      <div className="bits">
        火星读数 <b>{[...bits].map((n) => 1 - Number(n)).join("")}</b>
      </div>
      <button
        className="soft"
        onClick={() =>
          setBits(
            Array.from({ length: 5 }, () => (Math.random() < 0.5 ? 0 : 1)).join(
              "",
            ),
          )
        }
      >
        再测五对
      </button>
      <p>
        {bits === "10110"
          ? "这次碰巧对了。下一轮你能保证重现吗？"
          : "你能选择再测一次，却无法指定下一次的结果。"}
        这个模拟只展示固定方向的随机关联，不能用来验证贝尔不等式。
      </p>
    </section>
  );
}
function locateQuote(el, text) {
  const search = text.replace(/\s/g, "");
  if (!search) return null;
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const positions = [];
  let content = "";
  while (walker.nextNode()) {
    const node = walker.currentNode;
    for (let i = 0; i < node.length; i++) {
      if (/\s/.test(node.data[i])) continue;
      content += node.data[i];
      positions.push([node, i]);
    }
  }
  const start = content.indexOf(search);
  if (start < 0) return null;
  const r = document.createRange(),
    end = positions[start + search.length - 1];
  r.setStart(...positions[start]);
  r.setEnd(end[0], end[1] + 1);
  return r;
}
function ReadingFigure({ reading, index }) {
  const [url, setUrl] = useState(null);
  const [large, setLarge] = useState(false);
  const ref = useRef();
  useEffect(() => {
    let alive = true;
    const observer = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        observer.disconnect();
        window.iw
          .call("readingImage", { key: reading.key, index })
          .then((src) => {
            if (alive) setUrl(src || "");
          })
          .catch(() => {
            if (alive) setUrl("");
          });
      },
      { rootMargin: "500px" },
    );
    observer.observe(ref.current);
    return () => {
      alive = false;
      observer.disconnect();
    };
  }, [reading.key, index]);
  const { alt: label, width, height } = reading.figures[index];
  const alt = label || "原文插图";
  return (
    <figure
      className="readingFigure"
      ref={ref}
      style={
        !url && width && height
          ? { aspectRatio: width + "/" + height, maxWidth: width }
          : undefined
      }
    >
      {url ? (
        <button onClick={() => setLarge(true)} aria-label={"放大图片 · " + alt}>
          <img src={url} alt={alt} />
        </button>
      ) : (
        <small>{url === null ? "载入插图…" : "图片未缓存，可在原文查看"}</small>
      )}
      {large && (
        <dialog
          ref={(n) => {
            if (n && !n.open) n.showModal();
          }}
          onClose={() => setLarge(false)}
          onClick={() => setLarge(false)}
          className="artZoom"
        >
          <img src={url} alt={alt} />
          <button aria-label="关闭大图">
            <X />
          </button>
        </dialog>
      )}
    </figure>
  );
}
export function Reader({ x }) {
  const reading = x.reading;
  const cover = useCover(reading?.figures.length ? null : x);
  const [fetching, setFetching] = useState(false);
  const figures = (after) =>
    reading?.figures.map((f, i) =>
      f.after === after ? (
        <ReadingFigure key={reading.key + i} reading={reading} index={i} />
      ) : null,
    );
  const feed = x.id.startsWith("feed-");
  const context = useApp();
  const {
    lib,
    items,
    byId,
    go,
    patch,
    editNote,
    ask,
    invoke,
    page,
    notice,
    lookup,
    collect,
    state,
    run,
    busy,
    update,
    previewPlan,
  } = context;
  async function fetchArticle() {
    setFetching(true);
    try {
      if (await invoke("loadReading", x.id)) await context.refresh();
    } finally {
      setFetching(false);
    }
  }
  useEffect(() => {
    if (
      feed &&
      !reading &&
      state.fetchCovers &&
      !offline &&
      !mobile &&
      x.rssSource
    )
      void fetchArticle();
  }, [x.id]);
  const ref = useRef();
  const [quote, setQuote] = useState("");
  const used = new Set();
  const [translated, setTranslation] = useState(null);
  const translation =
    x.translation || (translated?.body === x.body ? translated.text : null);
  const english = /[A-Za-z]{3,}\s+[A-Za-z]{2,}/.test(x.body);
  const parallel =
    (x.kind === "article" || feed) &&
    english &&
    /[\u3400-\u9fff]/.test(translation || "") &&
    x.body.split(/\n+/).filter(Boolean).length ===
      translation.split(/\n+/).filter(Boolean).length;
  const mode = translation
    ? page.language || (parallel ? "对照" : "正文")
    : "正文";
  async function cacheKey() {
    const value = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(x.body),
    );
    return Array.from(new Uint8Array(value), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
  }
  useEffect(() => {
    let live = true;
    const cached = lib.translations?.[x.id];
    if (cached && !x.translation)
      cacheKey()
        .then((key) => {
          if (live && key === cached.key)
            setTranslation({ body: x.body, text: cached.text });
        })
        .catch(() => {});
    return () => {
      live = false;
    };
  }, [x.id, x.body, lib.translations?.[x.id]]);
  const original = x.original && x.original.trim() !== x.body.trim();
  const highlight = lib.edition?.items.find((item) => item.id === x.id);
  const versions = (state.versions || []).filter((v) => v.item.id === x.id);
  async function translate() {
    try {
      const result = await run(
        { mode: "translate", input: x.body },
        "translate",
      );
      if (result.length > 120000) throw Error("译文过长，请分段提问");
      const key = await cacheKey();
      patch((l) => ({
        translations: { ...l.translations, [x.id]: { key, text: result } },
      }));
      setTranslation({ text: result, body: x.body });
      update({ language: "对照" });
    } catch (e) {
      notice(e.message);
    }
  }
  function openWord() {
    const s = window.getSelection();
    const text =
      s?.anchorNode?.parentElement?.closest("p,blockquote,div.originalText")
        ?.innerText || x.body;
    const sentence =
      text.split(/(?<=[。？！.!?])\s+/).find((t) => t.includes(quote)) || quote;
    lookup({ word: quote, quote: sentence.slice(0, 10000), ref: x.id });
    s?.removeAllRanges();
  }
  const paragraphs = (mode === "译文" && translation ? translation : x.body)
    .split(/\n+/)
    .filter(Boolean);
  const chinese = translation?.split(/\n+/).filter(Boolean) || [];
  const notes = lib.notes.filter((n) => n.ref === x.id);
  const event = x.kind === "event";
  useEffect(() => {
    if (!page.quote) return;
    const range = locateQuote(ref.current, page.quote);
    if (!range) {
      notice("正文可能已更新，原始选段仍保存在笔记中");
      return;
    }
    const frame = requestAnimationFrame(() => {
      range.startContainer.parentElement.scrollIntoView({ block: "center" });
      if (CSS.highlights) CSS.highlights.set("note", new Highlight(range));
    });
    return () => {
      cancelAnimationFrame(frame);
      CSS.highlights?.delete("note");
    };
  }, [page.quote, x.id]);
  useEffect(() => {
    const change = () => {
      const s = window.getSelection();
      setQuote(
        s?.rangeCount &&
          ref.current?.contains(s.getRangeAt(0).commonAncestorContainer)
          ? s.toString().trim().slice(0, 10000)
          : "",
      );
    };
    document.addEventListener("selectionchange", change);
    return () => document.removeEventListener("selectionchange", change);
  }, [x]);
  const conceptLinks = x.links.map((k) => byId.get(k)).filter(Boolean);
  const related = items.filter(
    (y) =>
      y.kind === "event" &&
      y.id !== x.id &&
      (event
        ? y.topics.some((t) => x.topics.includes(t))
        : y.links.includes(x.id)),
  );
  return (
    <div className="reading">
      <div className="row tools">
        <Back />
        <div className="actions">
          <Icon
            label="减小字号"
            disabled={lib.size <= 16}
            onClick={() => patch({ size: lib.size - 1 })}
          >
            <AArrowDown />
          </Icon>
          <Icon
            label="增大字号"
            disabled={lib.size >= 24}
            onClick={() => patch({ size: lib.size + 1 })}
          >
            <AArrowUp />
          </Icon>
          <Save x={x} />
          <Icon label="写笔记" onClick={() => editNote({ ref: x.id, quote })}>
            <StickyNote />
          </Icon>
          {!offline && (
            <button className="soft" onClick={() => ask(x, quote)}>
              <MessagesSquare />
              提问
            </button>
          )}
        </div>
      </div>
      <Crumbs />
      <article
        className={"prose" + (mode === "对照" ? " bilingual" : "")}
        ref={ref}
        style={{ "--size": lib.size + "px" }}
      >
        <div className="tag">
          {reading?.format ||
            (feed && x.body.length < 600 ? "订阅摘要" : null) ||
            {
              event: "事件简报",
              concept: "概念",
              topic: "专题",
              timeline: "时间线",
              source: "原文",
              article: "文章",
            }[x.kind]}
          　/　{x.topics.join(" · ")}
        </div>
        <h1>{x.title}</h1>
        {reading?.originalTitle && reading.originalTitle !== x.title && (
          <p className="readingOriginal">{reading.originalTitle}</p>
        )}
        <Meta x={x} />
        {reading?.credit && <small>{reading.credit}</small>}
        {feed &&
          (!reading ||
            reading.format === "仅摘要" ||
            reading.format === "视频介绍" ||
            reading.format === "音频介绍") && (
            <div className="articleOps">
              {!reading && x.rssSource && !mobile && !offline && (
                <button
                  className="soft"
                  disabled={fetching}
                  onClick={fetchArticle}
                >
                  {fetching ? "正在读取原网页…" : "加载图文正文"}
                </button>
              )}
              {x.url && (
                <button
                  className="link"
                  onClick={() => invoke("external", x.url)}
                >
                  {reading?.format === "视频介绍"
                    ? "观看原视频"
                    : reading?.format === "音频介绍"
                      ? "收听原音频"
                      : "打开来源网页"}{" "}
                  <ArrowUpRight />
                </button>
              )}
            </div>
          )}
        {!!x.aliases?.length && <small>也称 {x.aliases.join(" · ")}</small>}
        {highlight && (
          <blockquote>
            <small>AI 精选 · 据来源摘要整理</small>
            <b>{highlight.title}</b>
            <br />
            {highlight.summary}
          </blockquote>
        )}
        {x.update && <blockquote>最新进展　{x.update}</blockquote>}
        {!offline && (
          <div className="articleOps">
            {lib.kept?.includes(x.id) ? (
              <small>已收录到书架</small>
            ) : (
              <button
                className="link"
                onClick={() =>
                  collect({
                    id: x.id,
                    type: x.id.startsWith("feed-") ? "source" : x.kind,
                    title: x.title,
                  })
                }
              >
                <BookOpen />
                收录
              </button>
            )}
            {english && !translation && (
              <button
                className="link"
                disabled={!!busy || fetching}
                onClick={() =>
                  state.active ? translate() : go("ai", "settings")
                }
                title="发送本文给所选翻译模型"
              >
                {busy === "translate" ? "翻译中…" : "AI 翻译"}
              </button>
            )}
            {busy === "translate" && (
              <button className="link" onClick={() => invoke("cancel")}>
                停止翻译
              </button>
            )}
            {!x.translation && translation && (
              <small>AI 译文 · 已保存到本机</small>
            )}
            {versions.length > 0 && (
              <details>
                <summary>历史版本 · {versions.length}</summary>
                {versions.map((v, i) => (
                  <button
                    className="file"
                    key={i}
                    onClick={async () => {
                      const p = await invoke("revert", {
                        id: x.id,
                        time: v.time,
                      });
                      if (p) previewPlan(p);
                    }}
                  >
                    {new Date(v.time).toLocaleString()} · 预览与恢复
                  </button>
                ))}
              </details>
            )}
          </div>
        )}
        {translation && (
          <Segments
            values={["正文", "对照", "译文"]}
            value={mode}
            change={(language) => update({ language })}
          />
        )}
        {!translation && english && <small>选中英文单词或短语即可查词。</small>}
        {x.occurred && x.occurred !== x.date && (
          <small>事件发生于 {dateText(x.occurred)} · 上方为报道日期</small>
        )}
        {x.source?.startsWith("AI ·") && (
          <small>AI 整理，信息未经独立核实</small>
        )}
        {!reading &&
          !["我的笔记", "Obsidian", "Markdown 导入"].includes(x.source) &&
          !(
            x.kind === "article" &&
            x.origin &&
            x.source?.startsWith("AI ·") &&
            x.body.length < 220
          ) &&
          !x.body.startsWith(x.summary.slice(0, 100)) && (
            <p className="abstract">
              {markText({ text: x.summary, x, used }, context)}
            </p>
          )}
        {figures(0)}
        {cover && !reading && (
          <figure>
            <img width="800" height="520" src={cover.src} alt={cover.label} />
            <figcaption>{cover.label}</figcaption>
          </figure>
        )}
        {(x.source === "Obsidian" ||
          x.source === "我的笔记" ||
          x.source === "Markdown 导入") &&
        mode === "正文" ? (
          <div className="doc">
            <Rich item={x}>{x.body}</Rich>
          </div>
        ) : (
          paragraphs.map((p, i) => (
            <React.Fragment key={i}>
              {p.startsWith("## ") ? (
                <h2>{p.slice(3)}</h2>
              ) : (
                <p>{markText({ text: p, x, used }, context)}</p>
              )}
              {mode === "对照" && chinese[i] && (
                <p className="translated">
                  {markText({ text: chinese[i], x, used }, context)}
                </p>
              )}
              {figures(i + 1)}
            </React.Fragment>
          ))
        )}
        {mode === "对照" &&
          chinese.slice(paragraphs.length).map((p, i) => (
            <p key={i} className="translated">
              {p}
            </p>
          ))}
        {original && (
          <details
            className="original"
            open={page.showOriginal || false}
            onToggle={(e) => {
              if (e.currentTarget.open !== !!page.showOriginal)
                update({ showOriginal: e.currentTarget.open });
            }}
          >
            <summary>
              查看原文 · {x.original.length.toLocaleString()} 字
            </summary>
            <div className="originalText pre">{x.original}</div>
          </details>
        )}
        <Blocks x={x} />
        {x.id === "real" && <Purchasing />}
        {x.id === "entangled" && <Entangle />}
        {x.url && (
          <button
            className="link source"
            onClick={() => invoke("external", x.url)}
          >
            查看来源 · {x.source || new URL(x.url).hostname}
            <ArrowUpRight />
          </button>
        )}
      </article>
      {quote && (
        <div className="selection" onMouseDown={(e) => e.preventDefault()}>
          {/[a-z]/i.test(quote) && quote.length <= 120 && (
            <button onClick={openWord}>
              <Languages />
              查词
            </button>
          )}
          <button onClick={() => editNote({ ref: x.id, quote })}>
            <StickyNote />
            批注
          </button>
          {!offline && (
            <button onClick={() => ask(x, quote)}>
              <Quote />
              引用提问
            </button>
          )}
        </div>
      )}
      <div className="end">
        <span>◆</span>
      </div>
      <Relations x={x} />
      {conceptLinks.length > 0 && (
        <>
          <h2>关联概念</h2>
          <div className="chips">
            {conceptLinks.map((t) => (
              <button key={t.id} onClick={() => go(t.id)}>
                {t.title}
                <ArrowUpRight size={15} />
              </button>
            ))}
          </div>
        </>
      )}
      <h2>所属专题</h2>
      <div className="chips">
        {x.topics.map((t) => (
          <button key={t} onClick={() => go(t, "topics")}>
            {t}
          </button>
        ))}
      </div>
      {!!notes.length && (
        <>
          <h2>我的笔记</h2>
          <NoteList notes={notes} />
        </>
      )}
      {related.length > 0 && (
        <>
          <h2>延伸阅读</h2>
          <Rows items={related} />
        </>
      )}
    </div>
  );
}
export function Peek({ value, close }) {
  const { source, anchor, choices } = value;
  const [choice, choose] = useState(0);
  const x = choices?.[choice] || value.x;
  const { go } = useApp();
  const ref = useRef();
  useEffect(() => {
    const el = ref.current;
    const place = () => {
      const a = anchor.getBoundingClientRect(),
        h = el.offsetHeight;
      if (a.bottom < 0 || a.top > innerHeight) {
        close();
        return;
      }
      el.style.left =
        Math.max(
          14,
          Math.min(
            innerWidth - el.offsetWidth - 14,
            a.left + a.width / 2 - el.offsetWidth / 2,
          ),
        ) + "px";
      el.style.top =
        Math.max(
          14,
          a.bottom + 12 + h < innerHeight ? a.bottom + 12 : a.top - h - 12,
        ) + "px";
    };
    place();
    el.querySelector("button")?.focus({ preventScroll: true });
    const outside = (e) => {
      if (!el.contains(e.target) && !anchor.contains(e.target)) close();
    };
    document.addEventListener("pointerdown", outside);
    anchor.closest("main")?.addEventListener("scroll", place);
    window.addEventListener("resize", place);
    return () => {
      anchor.closest("main")?.removeEventListener("scroll", place);
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("resize", place);
    };
  }, [value]);
  return (
    <section className="peek" role="dialog" aria-label="即时注解" ref={ref}>
      <div className="row">
        <h2>{x.title}</h2>
        <Icon label="关闭注解" onClick={close}>
          <X />
        </Icon>
      </div>
      {choices?.length > 1 && (
        <div className="chips">
          {choices.map((t, i) => (
            <button
              key={t.id}
              aria-pressed={i === choice}
              onClick={() => choose(i)}
            >
              {t.title}
            </button>
          ))}
        </div>
      )}
      <small>{x.english || x.topics[0]}</small>
      <p>{x.summary}</p>
      {source.contexts?.[x.id] && (
        <blockquote>{source.contexts[x.id]}</blockquote>
      )}
      <div className="row">
        <button className="link" onClick={() => go(x.id)}>
          深入了解 <ArrowRight />
        </button>
        <Save x={x} />
      </div>
    </section>
  );
}
export function NoteEditor({ draft, close }) {
  const { lib, patch, byId, go, collect } = useApp();
  const [mode, setMode] = useState("编辑"),
    [confirm, setConfirm] = useState(false);
  const current = byId.get(draft.ref);
  const n = lib.notes.find((x) => x.id === draft.id) || draft;
  function saveText(text) {
    const next = [
      { ...n, time: Date.now(), text },
      ...lib.notes.filter((x) => x.id !== n.id),
    ];
    patch({ notes: next });
  }
  return (
    <Modal
      title={current?.title || n.topic || "随手记"}
      close={close}
      wide
      finishLabel={mobile ? "完成" : undefined}
    >
      {n.quote && <blockquote>{n.quote}</blockquote>}
      <Segments value={mode} change={setMode} values={["编辑", "预览"]} />
      {mode === "编辑" ? (
        <textarea
          autoFocus
          placeholder="写下你的想法，支持 Markdown"
          value={n.text || ""}
          maxLength={100000}
          onChange={(e) => saveText(e.target.value)}
        />
      ) : (
        <div className="rich">
          <Rich>{n.text || "暂无内容"}</Rich>
        </div>
      )}
      <div className="row wrap noteActions">
        <small>
          {n.time
            ? mobile
              ? "已自动保存"
              : "自动保存到书架"
            : "输入后自动保存"}
        </small>
        {current && (
          <button
            className="link"
            onClick={() => {
              close();
              go(current.id, "read", false, n.quote || "");
            }}
          >
            回到原文
          </button>
        )}
        {!offline && n.text?.trim() && (
          <button
            className="link"
            onClick={() => {
              close();
              collect({
                id: n.id,
                type: "note",
                title: n.text.trim().slice(0, 45),
              });
            }}
          >
            收录
          </button>
        )}
        {n.time && (
          <button
            className="danger"
            onClick={() => {
              if (!confirm) return setConfirm(true);
              patch({ notes: lib.notes.filter((x) => x.id !== n.id) });
              close();
            }}
          >
            {confirm ? "确认删除" : "删除"}
          </button>
        )}
        {!mobile && (
          <button className="primary" onClick={close}>
            完成
          </button>
        )}
      </div>
    </Modal>
  );
}
