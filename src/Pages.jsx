import { useCover } from "./covers";
import React from "react";
import {
  ArrowUpRight,
  Plus,
  Download,
  Star,
  Network,
  StickyNote,
  Atom,
  Orbit,
  Brain,
  Landmark,
  History,
  Dna,
} from "lucide-react";
import {
  useApp,
  Head,
  Back,
  Segments,
  Marked,
  Meta,
  Save,
  FeedMenu,
  Rows,
  NoteList,
  Find,
  Empty,
  Icon,
} from "./shared";
const illustrations = {
  物理学: Atom,
  宇宙探索: Orbit,
  人工智能: Brain,
  经济学: Landmark,
  生命科学: Dna,
};
import { offline, mobile } from "./portable";
import { WordList } from "./Words";
import { RefreshCw, FolderOpen } from "lucide-react";
import editions from "../desktop/digest.cjs";
import { Digest } from "./Digest";
import { SubjectButton } from "./Subject";
import { Blocks, Crumbs, locateTimeline } from "./Blocks";
export function Discover() {
  const { go, items, topics, lib, page, update, reload, loading } = useApp();
  const touch = React.useRef(0);
  const filter = page.filter || "全部";
  const enriched = items.filter(
    (x) =>
      x.kind === "event" ||
      x.kind === "source" ||
      x.id === "iw-english" ||
      (x.kind === "article" &&
        !x.origin &&
        x.source !== "Obsidian" &&
        !x.id.startsWith("iw-")),
  );
  const events = enriched.filter(
    (x) => !lib.hidden?.includes(x.id) && !lib.muted?.includes(x.source),
  );
  const { ordered: preferred, count: featuredCount } = React.useMemo(
    () => editions.present(events, lib.edition),
    [items, lib.hidden, lib.muted, lib.edition],
  );
  const today = new Date().toLocaleDateString("sv-SE");
  const shown = preferred.filter(
    (x) =>
      filter === "全部" ||
      (filter === "关注"
        ? x.topics.some((t) => lib.interests.includes(t))
        : filter === "今日"
          ? x.date === today
          : x.topics.includes(filter)),
  );
  const [lead, ...rest] = shown;
  const cover = useCover(lead);
  const archive = lead?.id === "m87";
  const news = events.filter((x) => x.date === today).length;
  const sorts = [
    ...lib.interests.filter((t) => events.some((e) => e.topics.includes(t))),
    ...topics.filter(
      (t) =>
        !lib.interests.includes(t) && events.some((e) => e.topics[0] === t),
    ),
  ];
  return (
    <>
      <div
        className="stream"
        onTouchStart={(e) => {
          touch.current =
            e.currentTarget.closest("main").scrollTop === 0
              ? e.touches[0].clientY
              : 0;
        }}
        onTouchEnd={(e) => {
          if (touch.current && e.changedTouches[0].clientY - touch.current > 85)
            reload();
          touch.current = 0;
        }}
      >
        <Head title="发现">
          <div className="actions">
            <span className="today">
              {new Date().toLocaleDateString("zh-CN", {
                year: "numeric",
                month: "long",
                day: "numeric",
                weekday: "long",
              })}
            </span>
            {!offline && <Digest />}
            {!offline && (
              <Icon
                label="刷新信息流"
                disabled={loading}
                className={loading ? "spin" : ""}
                onClick={reload}
              >
                <RefreshCw />
              </Icon>
            )}
            {!offline && (
              <button
                className="soft feedButton"
                onClick={() => go(null, "feeds")}
              >
                <Plus />
                订阅源
              </button>
            )}
          </div>
        </Head>
        <div className="filters">
          {[
            ...new Set([
              "全部",
              ...(lib.interests.length ? ["关注"] : []),
              ...(news ? ["今日"] : []),
              ...sorts,
            ]),
          ].map((t) => (
            <button
              key={t}
              aria-pressed={filter === t}
              onClick={() => update({ filter: t, visible: 25 })}
            >
              {t}
            </button>
          ))}
        </div>
        {loading && <small role="status">正在刷新来源…</small>}
        {lead ? (
          <>
            <article
              onClick={(e) => {
                if (
                  !e.target.closest("button,dialog,a") &&
                  !window.getSelection()?.toString()
                )
                  go(lead.id);
              }}
              className={"lead " + (cover ? "" : "plainLead")}
              style={{
                "--image": cover
                  ? 'url("' + new URL(cover.src, document.baseURI).href + '")'
                  : "none",
              }}
            >
              <div className="leadText">
                <div className="kicker">
                  <Star size={15} fill="currentColor" />
                  {lead.aiPick
                    ? "AI 精选"
                    : archive
                      ? "馆藏精选"
                      : lead.date === today
                        ? "今日阅读"
                        : "本期选读"}
                  <b /> {lead.topics[0]}
                </div>
                <h2>
                  <button onClick={() => go(lead.id)}>
                    {archive ? (
                      <>
                        黑洞的第一张照片，
                        <br />
                        拍到的是什么？
                      </>
                    ) : (
                      lead.title
                    )}
                  </button>
                </h2>
                <p>
                  <Marked text={lead.summary} x={lead} />
                </p>
                {lead.update && <p>新进展 · {lead.update}</p>}
                <Meta x={lead} />
              </div>
              <Save x={lead} />
              <div className="leadMore">
                <FeedMenu x={lead} />
              </div>
            </article>
            {rest.length > 0 && (
              <>
                <div className="sectionTitle row">
                  <h2>
                    {archive
                      ? "继续探索"
                      : featuredCount > 1 && filter === "全部"
                        ? "本期精选"
                        : "更多简报"}
                  </h2>
                  <span className="muted">{rest.length} 篇</span>
                </div>
                <Rows
                  items={rest}
                  divider={
                    filter === "全部" && featuredCount > 1
                      ? featuredCount - 1
                      : null
                  }
                />
              </>
            )}
          </>
        ) : (
          <Empty>
            没有符合筛选条件的简报
            <button className="link" onClick={() => update({ filter: "全部" })}>
              查看全部
            </button>
          </Empty>
        )}
      </div>
    </>
  );
}
function mainSubject(rows, name) {
  return rows.find(
    (x) => (x.kind === "topic" || x.kind === "timeline") && x.title === name,
  );
}

function topicCards(items) {
  const groups = new Map();
  for (const row of items) {
    for (const name of new Set(row.topics)) {
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(row);
    }
  }
  return [...groups]
    .map(([name, rows]) => {
      const primary = mainSubject(rows, name);
      const lines = primary?.blocks?.filter((b) => b.type === "timeline") || [];
      const terms = rows.filter((x) => x.kind === "concept");
      const related = rows.filter((x) => x !== primary && x.kind !== "concept");
      let stats, preview;
      if (lines.length) {
        const count = lines.reduce(
          (total, line) => total + line.points.length,
          0,
        );
        stats =
          (lines.length === 1 ? "时间线" : lines.length + " 条时间线") +
          " · " +
          count +
          " 个节点";
        preview = (
          lines.length === 1
            ? lines[0].points.slice(0, 3).map((p) => p.label)
            : lines.slice(0, 3).map((l) => l.title)
        ).join(" · ");
      } else {
        const refs = primary?.blocks?.find((b) => b.type === "reference")?.ids
          .length;
        const labels = [];
        if (primary) labels.push(refs ? refs + " 份材料" : "专题导读");
        if (terms.length) labels.push(terms.length + " 个概念");
        if (related.length) labels.push(related.length + " 条内容");
        stats = labels.join(" · ");
        preview =
          primary?.summary ||
          terms
            .slice(0, 3)
            .map((x) => x.title)
            .join(" · ") ||
          related[0]?.title;
      }
      return { name, rows, primary, lines, stats, preview };
    })
    .sort((a, b) => Number(!!b.primary) - Number(!!a.primary));
}
function TopicDirectory() {
  const { go, items, page, update } = useApp();
  const cards = React.useMemo(() => topicCards(items), [items]);
  const query = page.topicQuery || "",
    q = query.trim().toLowerCase();
  const limit = page.topicCount || 48;
  const includes = (value) => value?.toLowerCase().includes(q);
  const results = cards.flatMap((card) => {
    if (page.onlyLines && !card.lines.length) return [];
    if (!q || includes(card.name)) return [card];
    const match = locateTimeline(card.primary, query);
    if (match) return [{ ...card, preview: match.preview }];
    const row = card.rows.find(
      (x) =>
        includes(x.title) || includes(x.english) || x.aliases?.some(includes),
    );
    return row ? [{ ...card, preview: row.title }] : [];
  });
  return (
    <>
      <Head title="专题">
        <SubjectButton />
      </Head>
      <div className="row topicSearch">
        <Find
          placeholder="搜索专题、概念或事件"
          value={query}
          set={(topicQuery) => update({ topicQuery, topicCount: 48 })}
        />
        {(page.onlyLines || cards.some((c) => c.lines.length > 0)) && (
          <button
            className={page.onlyLines ? "primary" : "soft"}
            aria-pressed={!!page.onlyLines}
            onClick={() =>
              update({ onlyLines: !page.onlyLines, topicCount: 48 })
            }
          >
            <History />
            时间线
          </button>
        )}
      </div>
      <div className="topicGrid">
        {results.slice(0, limit).map(({ name, stats, preview, lines }, i) => {
          const Symbol = lines.length
            ? History
            : Object.hasOwn(illustrations, name)
              ? illustrations[name]
              : Network;
          return (
            <button
              className={"topic tint" + (i % 4)}
              key={name}
              onClick={() => go(name, "topics")}
            >
              <Symbol />
              <h2>{name}</h2>
              <p>{stats}</p>
              {preview && <span>{preview}</span>}
              <ArrowUpRight />
            </button>
          );
        })}
      </div>
      {!results.length && <Empty>没有匹配的专题</Empty>}
      {results.length > limit && (
        <button
          className="soft nextTopics"
          onClick={() => update({ topicCount: limit + 48 })}
        >
          查看更多专题
        </button>
      )}
    </>
  );
}
export function Topics() {
  const { go, items, lib, page, editNote, byId } = useApp();
  const t = page.id;
  if (!t) return <TopicDirectory />;
  const all = items.filter((x) => x.topics.includes(t)),
    terms = all.filter((x) => x.kind === "concept");
  const notes = lib.notes.filter((n) => n.topic === t);
  const subject = mainSubject(all, t);
  const related = all.filter(
    (x) => x.kind !== "concept" && x.id !== subject?.id,
  );
  return (
    <>
      <Back />
      <Crumbs />
      <Head title={t}>
        <div className="actions topicActions">
          <SubjectButton subject={subject} topic={t} />
          <button className="soft" onClick={() => editNote({ topic: t })}>
            <StickyNote />
            专题笔记
          </button>
        </div>
      </Head>
      {subject && (
        <>
          <p>{subject.body}</p>
          <Blocks x={subject} />
        </>
      )}
      {terms.length > 0 && (
        <>
          <div className="sectionTitle row">
            <h2>概念地图</h2>
            <small>
              已读 {terms.filter((x) => lib.history.includes(x.id)).length} /{" "}
              {terms.length}
            </small>
          </div>
          <div className="tree">
            {terms.map((x) => (
              <div className="branch" key={x.id}>
                <button onClick={() => go(x.id)}>
                  <span
                    className={lib.history.includes(x.id) ? "read" : "unread"}
                  />
                  {x.title}
                </button>
                <div>
                  {x.links.map((id) => (
                    <button key={id} onClick={() => go(id)}>
                      {byId.get(id)?.title}
                      <ArrowUpRight size={14} />
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
      {!!related.length && (
        <>
          <div className="sectionTitle">
            <h2>相关内容</h2>
          </div>
          <Rows items={related} />
        </>
      )}
      {notes.length > 0 && (
        <>
          <h2>专题笔记</h2>
          <NoteList notes={notes} />
        </>
      )}
    </>
  );
}
function titleFirst(query) {
  const match = (x) =>
    x.title.toLowerCase().includes(query) ||
    !!x.reading?.originalTitle?.toLowerCase().includes(query);
  return (a, b) => Number(match(b)) - Number(match(a));
}
export function Library() {
  const { lib, byId, page, editNote, update, saveFile, go } = useApp();
  const tab = page.tab || "文章收藏",
    q = page.q || "",
    notes = tab === "笔记";
  const query = q.trim().toLowerCase();
  const includes = (text) => text?.toLowerCase().includes(query);
  const items = (
    tab === "已收录"
      ? lib.kept || []
      : tab === "阅读历史"
        ? lib.history
        : lib.saved
  )
    .map((id) => byId.get(id))
    .filter(
      (x) =>
        x &&
        (tab === "阅读历史" ||
          tab === "已收录" ||
          (tab === "文章收藏" ? x.kind !== "concept" : x.kind === "concept")) &&
        [
          x.title,
          x.reading?.originalTitle,
          x.summary,
          x.body,
          x.translation,
        ].some(includes),
    );
  if (query) items.sort(titleFirst(query));
  return (
    <>
      <Head title="书架">
        <div className="actions">
          {!offline && !mobile && (
            <button className="soft" onClick={() => go(null, "vault")}>
              <FolderOpen />
              资料库
            </button>
          )}
          <button className="primary" onClick={() => editNote({})}>
            <Plus />
            随手记
          </button>
        </div>
      </Head>
      <Segments
        values={[
          "文章收藏",
          "概念收藏",
          "笔记",
          ...(!offline ? ["已收录"] : []),
          "生词本",
          "阅读历史",
        ]}
        value={tab}
        change={(tab) => update({ tab, q: "" })}
      />
      <div className="row gap">
        <Find placeholder={"搜索" + tab} value={q} set={(q) => update({ q })} />
        {notes && lib.notes.length > 0 && (
          <Icon label="导出 Markdown" onClick={() => saveFile("export")}>
            <Download />
          </Icon>
        )}
      </div>
      {tab === "生词本" ? (
        <WordList q={q} />
      ) : notes ? (
        <NoteList
          notes={lib.notes.filter((n) =>
            includes(
              n.text +
                (n.quote || "") +
                (byId.get(n.ref)?.title || n.topic || ""),
            ),
          )}
        />
      ) : (
        <Rows
          items={items}
          empty={
            q
              ? "没有匹配的内容"
              : tab === "阅读历史"
                ? "打开文章或概念后，可以从这里继续阅读。"
                : "点一下书签，就能把喜欢的内容留在这里。"
          }
        />
      )}
    </>
  );
}
export function SearchPage() {
  const { page, update, items, lib, byId, go, explain, busy, state, invoke } =
    useApp();
  const provider = state.models.find((m) => m.id === state.active);
  const term = page.q?.trim() || "";
  const q = (page.q || "").trim().toLowerCase();
  const notes = lib.notes.filter((n) =>
    (
      n.text +
      (n.quote || "") +
      (n.topic || "") +
      (byId.get(n.ref)?.title || "")
    )
      .toLowerCase()
      .includes(q),
  );
  const matches = [...byId.values()]
    .filter((x) =>
      [
        x.title,
        x.reading?.originalTitle,
        x.english,
        ...(x.aliases || []),
        x.summary,
        x.body,
        x.original,
        x.translation,
        x.source,
        ...x.topics,
      ].some((t) => t?.toLowerCase().includes(q)),
    )
    .sort(titleFirst(q));
  return (
    <>
      <Back />
      <Head title="搜索" />
      <Find focus value={page.q || ""} set={(q) => update({ q })} />
      {!offline &&
        q &&
        term.length <= 80 &&
        !items.some(
          (x) =>
            x.kind === "concept" &&
            [x.title, x.english, ...(x.aliases || [])].some(
              (t) => t?.toLowerCase() === q,
            ),
        ) && (
          <div className="row wrap hint">
            <div>
              <b>了解「{term}」</b>
              <small>
                {provider
                  ? "仅发送这个词给 " + provider.model + "，可能产生费用。"
                  : "配置模型后可以生成概念解释。"}
              </small>
            </div>
            {busy === "concept" ? (
              <button className="soft" onClick={() => invoke("cancel")}>
                取消生成
              </button>
            ) : (
              <button
                className="soft"
                disabled={!!busy}
                onClick={() =>
                  provider ? explain(term) : go("ai", "settings")
                }
              >
                {provider ? "生成概念解释" : "配置模型"}
              </button>
            )}
          </div>
        )}
      {q ? (
        <>
          {!!notes.length && (
            <>
              <h2>笔记</h2>
              <NoteList notes={notes} />
            </>
          )}
          <Rows items={matches} empty="没有匹配的文章或概念" />
        </>
      ) : (
        <>
          <h2>探索概念</h2>
          <div className="chips">
            {items
              .filter((x) => x.kind === "concept")
              .slice(0, 18)
              .map((x) => (
                <button key={x.id} onClick={() => go(x.id)}>
                  {x.title}
                </button>
              ))}
          </div>
        </>
      )}
    </>
  );
}
