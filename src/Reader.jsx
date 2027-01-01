import { useCover } from "./covers";
import React, { useEffect, useRef, useState } from "react";
import editorial from "../desktop/editorial.cjs";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { ReadingFlow, useReadingPosition } from "./ReadingFlow";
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
  ListTree,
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
export function Reader({ x }) {
  const reading = x.reading;
  const cover = useCover(reading ? null : x);
  const [fetching, setFetching] = useState(false);
  const [contents, setContents] = useState(false);
  const feed = x.id.startsWith("feed-");
  const programme = editorial.programme(x);
  const preview = reading?.format === "仅摘要";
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
      !programme &&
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
  const aligned =
    !!translation &&
    x.body.split(/\n+/).filter(Boolean).length ===
      translation.split(/\n+/).filter(Boolean).length;
  const parallel =
    aligned &&
    (x.kind === "article" || feed) &&
    english &&
    /[\u3400-\u9fff]/.test(translation);
  const mode = translation
    ? page.language === "对照" && !aligned
      ? "正文"
      : page.language || (parallel ? "对照" : "正文")
    : "正文";
  const fullRead = !!reading && !preview && !programme && x.body.length >= 260;
  const remember = useReadingPosition(ref, fullRead, mode, lib.size);
  const languages = translation && (
    <Segments
      values={aligned ? ["正文", "对照", "译文"] : ["正文", "译文"]}
      value={mode}
      change={(language) => {
        if (mode !== language) {
          remember();
          update({ language });
        }
      }}
    />
  );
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
  const roles = ((mode !== "译文" || aligned) && reading?.roles) || {};
  const sections = Object.keys(roles)
    .map(Number)
    .filter((i) => roles[i] === "heading" && paragraphs[i]);
  const endnotes = sections.find((i) =>
    /^(Endnotes|尾注|注释)$/i.test(paragraphs[i]),
  );
  function jump(index) {
    setContents(false);
    requestAnimationFrame(() => {
      const block = ref.current?.querySelector(
        '[data-paragraph="' + index + '"]',
      );
      if (!block) return;
      const notes = block.closest("details");
      if (notes) notes.open = true;
      block.scrollIntoView({ block: "start" });
    });
  }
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
      <div className={"row tools" + (fullRead ? " readerTools" : "")}>
        <Back />
        {fullRead && languages}
        <div className="actions">
          {sections.length >= 2 && (
            <Icon label="文章目录" onClick={() => setContents(true)}>
              <ListTree />
            </Icon>
          )}
          <Icon
            label="减小字号"
            disabled={lib.size <= 16}
            onClick={() => {
              remember();
              patch({ size: lib.size - 1 });
            }}
          >
            <AArrowDown />
          </Icon>
          <Icon
            label="增大字号"
            disabled={lib.size >= 24}
            onClick={() => {
              remember();
              patch({ size: lib.size + 1 });
            }}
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
        {fullRead && <span className="readProgress" aria-hidden="true" />}
      </div>
      {contents && (
        <Modal title="文章目录" close={() => setContents(false)}>
          <div className="articleContents" role="navigation" aria-label="章节">
            {sections.map((i, j) => (
              <button key={i} className="file" onClick={() => jump(i)}>
                <small>{String(j + 1).padStart(2, "0")}</small>
                <span>
                  {mode === "对照"
                    ? chinese[i] || paragraphs[i]
                    : paragraphs[i]}
                </span>
              </button>
            ))}
          </div>
        </Modal>
      )}
      <Crumbs />
      <article
        className={"prose" + (mode === "对照" ? " bilingual" : "")}
        ref={ref}
        style={{ "--size": lib.size + "px" }}
      >
        <div className="tag">
          {x.blocks?.some((b) => b.type === "collection")
            ? "合辑"
            : reading?.format ||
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
        {feed && (!reading || preview || programme) && (
          <div className="readingNotice">
            {programme ? (
              "这是此前保存的音视频节目介绍，已移出推荐。"
            ) : fetching ? (
              <span role="status">正在从来源加载图文正文…</span>
            ) : preview ? (
              "来源仅提供预览，以下内容不完整。"
            ) : x.body.length < 600 ? (
              "以下是订阅源提供的摘要。"
            ) : (
              "以下是订阅源提供的内容。"
            )}
            <div className="articleOps">
              {!programme &&
                x.rssSource &&
                !mobile &&
                !offline &&
                !reading?.gaps?.length &&
                !fetching && (
                  <button className="soft" onClick={fetchArticle}>
                    {preview ? "重试加载正文" : "加载图文正文"}
                  </button>
                )}
              {x.url && (
                <button
                  className="link"
                  onClick={() => invoke("external", x.url)}
                >
                  打开来源网页 <ArrowUpRight />
                </button>
              )}
            </div>
          </div>
        )}
        {fetching && fullRead && (
          <small role="status">正文已加载，正在读取插图…</small>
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
                disabled={!!busy || (fetching && !fullRead)}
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
        {!fullRead && languages}
        {translation && !aligned && (
          <small>译文与原文段数不同，可切换阅读。</small>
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
          <ReadingFlow
            {...{
              x,
              paragraphs,
              roles,
              chinese,
              mode,
              endnotes,
              used,
              fetching,
            }}
            retryImages={
              feed && x.rssSource && !offline && !mobile ? fetchArticle : null
            }
          />
        )}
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
        {x.url && !(feed && (!reading || preview || programme)) && (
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
