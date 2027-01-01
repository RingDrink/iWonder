import React, { useState } from "react";
import { useCover } from "./covers";
import { ArrowUpRight, ChevronRight, Search } from "lucide-react";
import { useApp, Rows, Segments, Empty, Find } from "./shared";
function pointMatches(p, q) {
  return [p.when, p.end, p.detail, p.label, p.topic]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
    .includes(q);
}
export function locateTimeline(item, query) {
  const term = query?.trim();
  if (!term || !item?.blocks) return;
  const q = term.toLowerCase();
  if (item.title.toLowerCase().includes(q)) return;
  const lines = item.blocks.filter((b) => b.type === "timeline");
  for (const line of lines) {
    if (line.title.toLowerCase().includes(q))
      return { line, preview: line.title };
    const point = line.points.find((p) => pointMatches(p, q));
    if (point)
      return { line, filter: term, preview: point.when + " · " + point.label };
  }
}
function Timeline({ block, index, initialQuery }) {
  const { go, page, update, byId } = useApp();
  const q = page["lineQuery" + index] ?? initialQuery ?? "",
    limit = page["lineLimit" + index] || 35;
  const points = q
    ? block.points.filter((p) => pointMatches(p, q.trim().toLowerCase()))
    : block.points;
  const change = (value) =>
    update({ ["lineQuery" + index]: value, ["lineLimit" + index]: 35 });
  return (
    <section className="timeline">
      <div className="row">
        <h2>{block.title}</h2>
        <small>{points.length} 个节点</small>
      </div>
      {(block.points.length > 10 || q) && (
        <div className="row topicSearch">
          <Find placeholder="查找年代或事件" value={q} set={change} />
          {q && (
            <button className="soft" onClick={() => change("")}>
              查看全部
            </button>
          )}
        </div>
      )}
      {points.slice(0, limit).map((p, i) => {
        const linked = byId.has(p.target) || p.topic;
        const dateLabel = p.when + (p.end ? " — " + p.end : "");
        const pointStyle =
          dateLabel.replace(/[^\x00-\x7F]/g, "xx").length > 13
            ? "point longDate"
            : "point";
        const content = (
          <>
            <time>{dateLabel}</time>
            <span>
              <b>{p.label}</b>
              {p.detail && <small>{p.detail}</small>}
            </span>
            {linked && <ChevronRight />}
          </>
        );
        return linked ? (
          <button
            key={i}
            onClick={() => (p.target ? go(p.target) : go(p.topic, "topics"))}
            className={pointStyle}
          >
            {content}
          </button>
        ) : (
          <div key={i} className={pointStyle}>
            {content}
          </div>
        );
      })}
      {!points.length && <Empty>没有匹配的节点</Empty>}
      {points.length > limit && (
        <button
          className="soft"
          onClick={() => update({ ["lineLimit" + index]: limit + 35 })}
        >
          继续到 {points[limit].when}
        </button>
      )}
    </section>
  );
}
export function Crumbs() {
  const { stack, byId, jump } = useApp();
  const pages = stack
    .map((p, i) => ({
      index: i,
      title:
        p.key === "topics"
          ? p.id || "专题"
          : p.key === "read"
            ? byId.get(p.id)?.title
            : null,
    }))
    .filter((p) => p.title);
  if (pages.length < 2) return null;
  return (
    <div className="crumbs">
      {pages.slice(-4).map((p, i, all) => (
        <React.Fragment key={p.index}>
          {i > 0 && <ChevronRight />}
          <button
            title={p.title}
            disabled={i === all.length - 1}
            onClick={() => jump(p.index)}
          >
            {p.title}
          </button>
        </React.Fragment>
      ))}
    </div>
  );
}
function CollectionEntry({ item }) {
  const { go } = useApp();
  const cover = useCover(item.reading?.figures.length ? item : null, true);
  return (
    <button className="file collectionEntry" onClick={() => go(item.id)}>
      {cover && <img src={cover.src} alt="" />}
      <span>
        <strong>{item.title}</strong>
        <small>{item.summary}</small>
      </span>
      <ChevronRight />
    </button>
  );
}
export function Blocks({ x }) {
  const { go, byId, page, update, stack } = useApp();
  const parent = stack.at(-2);
  const query =
    page.key === "topics" && parent?.key === "topics" && !parent.id
      ? parent.topicQuery
      : "";
  const match = React.useMemo(() => locateTimeline(x, query), [x, query]);
  const blocks = x.blocks || [],
    lines = blocks.filter((b) => b.type === "timeline");
  const selected = lines[page.activeLine] || match?.line || lines[0];
  return (
    <div className="blocks">
      {lines.length > 1 && (
        <Segments
          values={lines.map((b, i) => i + 1 + ". " + b.title)}
          value={lines.indexOf(selected) + 1 + ". " + selected.title}
          change={(v) => update({ activeLine: parseInt(v) - 1 })}
        />
      )}
      {blocks.map((b, i) => {
        if (b.type === "timeline")
          return b === selected ? (
            <Timeline
              key={i}
              block={b}
              index={i}
              initialQuery={match?.line === b ? match.filter : ""}
            />
          ) : null;
        if (b.type === "table")
          return (
            <section key={i}>
              <h2>{b.title}</h2>
              <div className="tableWrap">
                <table>
                  <tbody>
                    {b.rows.map((row, j) => (
                      <tr key={j}>
                        {row.map((v, k) =>
                          j ? <td key={k}>{v}</td> : <th key={k}>{v}</th>,
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          );
        return (
          <section key={i}>
            <h2>{b.title}</h2>
            {b.ids.map((id, j) =>
              b.type === "collection" && byId.get(id)?.reading ? (
                <CollectionEntry key={j} item={byId.get(id)} />
              ) : (
                <button key={j} className="file" onClick={() => go(id)}>
                  <span>
                    {b.type === "reference"
                      ? "[" + (j + 1) + "] "
                      : b.type === "outline"
                        ? j + 1 + ". "
                        : ""}
                    {byId.get(id)?.title || id}
                  </span>
                  <ArrowUpRight />
                </button>
              ),
            )}
          </section>
        );
      })}
    </div>
  );
}
export function Relations({ x }) {
  const { items, byId, go, state, invoke } = useApp();
  const out = (x.refs || []).map((id) => byId.get(id)).filter(Boolean);
  const back = items.filter(
    (i) =>
      i.id !== x.id &&
      (i.refs?.includes(x.id) ||
        i.links.includes(x.id) ||
        i.blocks?.some(
          (b) =>
            b.ids?.includes(x.id) || b.points?.some((p) => p.target === x.id),
        )),
  );
  const path = state.vault?.paths?.[x.id];
  return (
    <>
      {path && (
        <button
          className="link source"
          onClick={() => invoke("openVault", x.id)}
        >
          在 Obsidian 打开 · {path}
          <ArrowUpRight />
        </button>
      )}
      {[
        [out, "文中链接"],
        [back, "反向链接"],
      ].map(
        ([list, name]) =>
          list.length > 0 && (
            <div key={name}>
              <h2>{name}</h2>
              <div className="chips">
                {list.map((i) => (
                  <button key={i.id} onClick={() => go(i.id)}>
                    {i.title}
                  </button>
                ))}
              </div>
            </div>
          ),
      )}
    </>
  );
}
