import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import katex from "katex";
import { X, ZoomIn, ZoomOut } from "lucide-react";
import { useApp, Icon, markText } from "./shared";

const Formula = React.memo(function Formula({ source, display = false }) {
  const ref = useRef();
  useLayoutEffect(() => {
    katex.render(source, ref.current, {
      displayMode: display,
      trust: false,
      throwOnError: false,
      strict: "ignore",
      maxExpand: 400,
      maxSize: 12,
    });
  }, [source, display]);
  return <span className="readerFormula" ref={ref} />;
});
function ReadingFigure({ reading, index, children }) {
  const [url, setUrl] = useState(null);
  const [large, setLarge] = useState(false);
  const [magnify, setMagnify] = useState(false);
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
  const { alt: label, width, height, credit } = reading.figures[index];
  const alt = label || "原文插图";
  return (
    <figure className="readingFigure" ref={ref} data-figure={index}>
      {url ? (
        <button onClick={() => setLarge(true)} aria-label={"放大图片 · " + alt}>
          <img
            src={url}
            alt={alt}
            width={width}
            height={height}
            decoding="async"
          />
        </button>
      ) : (
        <small
          className="imageSpace"
          style={
            url === null && width && height
              ? { aspectRatio: width + "/" + height, maxWidth: width }
              : undefined
          }
        >
          {url === null ? "载入插图…" : "图片未缓存，可在原文查看"}
        </small>
      )}
      {(children || credit) && (
        <figcaption>
          {children}
          {credit && <small>图片来源 · {credit}</small>}
        </figcaption>
      )}
      {large && (
        <dialog
          ref={(n) => {
            if (n && !n.open) n.showModal();
          }}
          aria-label={alt}
          onClose={() => {
            setLarge(false);
            setMagnify(false);
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) e.currentTarget.close();
          }}
          className={"artZoom" + (magnify ? " actualSize" : "")}
        >
          <button
            className="zoomCanvas"
            aria-label={magnify ? "适应窗口" : "查看细节"}
            onClick={() => setMagnify(!magnify)}
          >
            <img src={url} alt={alt} />
          </button>
          <div className="zoomTools">
            <Icon
              label={magnify ? "缩小" : "放大"}
              onClick={() => setMagnify(!magnify)}
            >
              {magnify ? <ZoomOut /> : <ZoomIn />}
            </Icon>
            <Icon
              label="关闭大图"
              onClick={(e) => e.currentTarget.closest("dialog").close()}
            >
              <X />
            </Icon>
          </div>
        </dialog>
      )}
    </figure>
  );
}
// Preserve paragraph identity when text reflows. Absolute scroll offsets are
// still used for the existing back stack and saved reading history.
export function useReadingPosition(ref, enabled, mode, size) {
  const anchor = useRef(null);
  function remember() {
    const article = ref.current;
    if (!article || !enabled) return;
    const top = article.parentElement
      .querySelector(".tools")
      .getBoundingClientRect().bottom;
    for (const el of article.querySelectorAll(
      "[data-paragraph], [data-figure]",
    )) {
      const r = el.getBoundingClientRect();
      if (!r.height || r.bottom - top < Math.min(20, r.height)) continue;
      if (r.top <= top + 64) anchor.current = { el, delta: r.top - top };
      break;
    }
  }
  useLayoutEffect(() => {
    const article = ref.current,
      saved = anchor.current;
    anchor.current = null;
    if (!saved?.el.isConnected || !article) return;
    const top = article.parentElement
      .querySelector(".tools")
      .getBoundingClientRect().bottom;
    article.closest("main").scrollTop +=
      saved.el.getBoundingClientRect().top -
      top -
      Math.max(saved.delta, 30 - saved.el.offsetHeight);
  }, [mode, size]);
  useEffect(() => {
    const article = ref.current;
    if (!article || !enabled) return;
    const main = article.closest("main");
    const progress = article.parentElement.querySelector(".readProgress");
    const measure = () => {
      const end =
        article.getBoundingClientRect().bottom -
        main.getBoundingClientRect().bottom +
        main.scrollTop;
      progress.style.transform =
        "scaleX(" + (end > 0 ? Math.min(1, main.scrollTop / end) : 1) + ")";
    };
    const watch = new ResizeObserver(measure);
    watch.observe(article);
    watch.observe(main);
    main.addEventListener("scroll", measure, { passive: true });
    return () => {
      watch.disconnect();
      main.removeEventListener("scroll", measure);
    };
  }, [enabled]);
  return remember;
}
export function ReadingFlow({
  x,
  paragraphs,
  roles,
  chinese,
  mode,
  endnotes,
  used,
  fetching,
  retryImages,
}) {
  const context = useApp();
  const { page } = context;
  const { reading } = x;
  const groups = new Map();
  function insert(f, index) {
    const after = Math.min(f.after, paragraphs.length);
    if (!groups.has(after)) groups.set(after, []);
    groups.get(after).push({ f, index });
  }
  reading?.figures?.forEach(insert);
  for (const gap of reading?.gaps || []) insert(gap);
  if (reading?.gaps?.length)
    for (const group of groups.values())
      group.sort((a, b) => a.f.slot - b.f.slot);
  const body = [],
    tail = [];
  for (let i = 0; i <= paragraphs.length; i++) {
    const out = endnotes !== undefined && i >= endnotes ? tail : body;
    const p = paragraphs[i],
      role = roles[i];
    const local = mode === "对照" && chinese[i] !== p ? chinese[i] : null;
    const marked = (text) => {
      if (!reading || !text.includes("\\("))
        return markText({ text, x, used }, context);
      return text
        .split(/(\\\(.+?\\\))/g)
        .map((part, j) =>
          j % 2 ? (
            <Formula key={j} source={part.slice(2, -2)} />
          ) : (
            <React.Fragment key={j}>
              {markText({ text: part, x, used }, context)}
            </React.Fragment>
          ),
        );
    };
    const pair = p && (
      <div
        key={i}
        data-paragraph={i}
        className={role ? "readBlock " + role : "readBlock"}
      >
        {role === "heading" || p.startsWith("## ") ? (
          <h2>
            {p.replace(/^## /, "")}
            {local && (
              <span className="translated">{local.replace(/^## /, "")}</span>
            )}
          </h2>
        ) : role === "equation" ? (
          <Formula source={p} display />
        ) : (
          <>
            <p>{marked(p)}</p>
            {local && <p className="translated">{marked(local)}</p>}
          </>
        )}
      </div>
    );
    const figures = groups.get(i) || [];
    const caption = role === "caption" && figures.length;
    const pictures = figures.map(({ f, index }, j) => {
      const label = caption && j === figures.length - 1 ? pair : null;
      if (index === undefined)
        return (
          <figure key={"gap-" + f.slot} className="readingFigure">
            <div className="figureGap">
              <small>{f.alt || "原文插图"}</small>
              {fetching ? (
                <small>正在加载…</small>
              ) : retryImages ? (
                <button className="link" onClick={retryImages}>
                  重试缺失插图
                </button>
              ) : (
                <small>插图未缓存，可在原文查看</small>
              )}
            </div>
            {label && <figcaption>{label}</figcaption>}
          </figure>
        );
      return (
        <ReadingFigure
          key={reading.key + "-" + (f.hash || index)}
          reading={reading}
          index={index}
        >
          {label}
        </ReadingFigure>
      );
    });
    if (pictures.length > 1 && !caption)
      out.push(
        <div className="readingGallery" key={"gallery-" + i}>
          {pictures}
        </div>,
      );
    else out.push(...pictures);
    if (!caption && pair) out.push(pair);
  }
  return (
    <>
      {body}
      {tail.length > 0 && (
        <details className="endnotes" open={!!page.quote || undefined}>
          <summary>尾注与参考资料</summary>
          {tail}
        </details>
      )}
    </>
  );
}
