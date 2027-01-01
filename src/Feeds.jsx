import React, { useState } from "react";
import { RefreshCw, Plus, ArrowRight } from "lucide-react";
import { useApp, Head, Back, Meta, Empty } from "./shared";
const examples = [
  ["Solidot", "https://www.solidot.org/index.rss", "科技"],
  ["IT之家", "https://www.ithome.com/rss/", "科技"],
  ["NASA", "https://www.nasa.gov/feed/", "宇宙探索"],
  ["Quanta", "https://www.quantamagazine.org/feed/", "基础科学"],
  ["Our World in Data", "https://ourworldindata.org/atom.xml", "数据观察"],
  [
    "美联储公告",
    "https://www.federalreserve.gov/feeds/press_all.xml",
    "经济学",
  ],
  [
    "MIT Technology Review",
    "https://www.technologyreview.com/feed/",
    "科技前沿",
  ],
  ["Hacker News 精选", "https://hnrss.org/frontpage?points=200", "开发者"],
];
export function Feeds() {
  const { lib, patch, invoke, notice, select, byId, go, refresh } = useApp();
  const [url, setUrl] = useState(""),
    [topic, setTopic] = useState(""),
    [rows, setRows] = useState(null),
    [pending, setPending] = useState(false),
    [chosen, setChosen] = useState([]);
  const feeds = lib.feeds || [];
  function add() {
    let u;
    try {
      u = new URL(url.trim());
    } catch {
      return notice("请检查订阅地址");
    }
    if (
      u.protocol !== "https:" ||
      u.username ||
      u.password ||
      u.href.length > 2048
    )
      return notice("请使用公开的 HTTPS 地址");
    if (feeds.some((f) => f.url === u.href))
      return notice("已经添加过这个来源");
    if (feeds.length >= 50) return notice("最多保存 50 个来源");
    patch({
      feeds: [...feeds, { url: u.href, topic: topic.trim() || "订阅" }],
    });
    setUrl("");
    setTopic("");
    notice("已添加，点「填充发现页」开始阅读");
  }
  async function fill() {
    setPending(true);
    const r = await invoke("reload");
    setPending(false);
    if (!r) return;
    if (r.count || !r.errors?.length) go(null, "discover", true);
    await refresh();
    notice(
      (r.count ? "新增 " + r.count + " 条" : "暂无新增") +
        (r.errors?.length ? " · " + r.errors[0] : ""),
    );
  }
  async function load(list) {
    setPending(true);
    setRows(null);
    setChosen([]);
    const items = new Map();
    for (const f of list) {
      const values = await invoke("feed", f);
      for (const v of values || []) items.set(v.id, v);
    }
    setRows([...items.values()].sort((a, b) => b.date.localeCompare(a.date)));
    setPending(false);
  }
  return (
    <>
      <Back />
      <Head title="订阅源">
        <button
          className="primary"
          disabled={pending || !feeds.length}
          onClick={() => load(feeds)}
        >
          <RefreshCw />
          {pending ? "读取中…" : "全部刷新"}
        </button>
      </Head>
      <p className="muted">
        添加公开 RSS 或 Atom
        地址。在发现页刷新可直接填充，下面可以逐条预览。每个来源最多预览 30
        条，原文语言和发布时间以来源为准。
      </p>
      <label className="check setting">
        <input
          type="checkbox"
          checked={!!lib.prefs?.autoFeeds}
          onChange={(e) =>
            patch({ prefs: { ...lib.prefs, autoFeeds: e.target.checked } })
          }
        />
        启动时自动刷新已订阅来源
      </label>
      <div className="starter">
        <div>
          <b>起步组合</b>
          <small>
            Solidot 看科技动态，Quanta 读科学长文，Our World in Data
            补充数据背景。可单独移除。
          </small>
        </div>
        <button
          className="soft"
          disabled={
            pending ||
            [0, 3, 4].every((i) => feeds.some((f) => f.url === examples[i][1]))
          }
          onClick={() => {
            const next = [0, 3, 4]
              .map((i) => examples[i])
              .filter(([, url]) => !feeds.some((f) => f.url === url))
              .map(([, url, topic]) => ({ url, topic }));
            if (feeds.length + next.length > 50)
              return notice("最多保存 50 个来源");
            patch({ feeds: [...feeds, ...next] });
            notice("已添加，可点填充发现页");
          }}
        >
          添加组合
        </button>
      </div>
      {feeds.length > 0 && (
        <div className="row gap">
          <strong>已订阅 {feeds.length} 个来源</strong>
          <button className="primary" disabled={pending} onClick={fill}>
            {pending ? "处理中…" : "填充发现页"}
            <ArrowRight />
          </button>
        </div>
      )}
      <div className="composer">
        <div className="chips">
          {examples.map(([name, link, t]) => (
            <button
              key={name}
              onClick={() => {
                setUrl(link);
                setTopic(t);
              }}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="feedForm">
          <input
            placeholder="https://… 订阅地址"
            aria-label="订阅地址"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
          <input
            placeholder="专题"
            aria-label="专题名称"
            value={topic}
            maxLength={60}
            onChange={(e) => setTopic(e.target.value)}
          />
          <button className="soft" disabled={!url.trim()} onClick={add}>
            <Plus />
            添加
          </button>
        </div>
      </div>
      {feeds.map((f) => (
        <div key={f.url} className="row wrap setting">
          <div>
            <b>{f.topic}</b>
            <small>{f.url}</small>
          </div>
          <div className="actions">
            <button
              className="link"
              disabled={pending}
              onClick={() => load([f])}
            >
              刷新
            </button>
            <button
              className="danger"
              disabled={pending}
              onClick={() => patch({ feeds: feeds.filter((v) => v !== f) })}
            >
              移除
            </button>
          </div>
        </div>
      ))}
      {rows &&
        (rows.length ? (
          <>
            <div className="row tools">
              <button
                className="link"
                onClick={() =>
                  setChosen(
                    chosen.length
                      ? []
                      : rows
                          .filter((x) => !byId.has(x.id))
                          .slice(0, 500)
                          .map((x) => x.id),
                  )
                }
              >
                {chosen.length ? "取消选择" : "选择未收录"}
              </button>
              <button
                className="primary"
                disabled={!chosen.length || chosen.length > 500}
                onClick={() =>
                  select(rows.filter((x) => chosen.includes(x.id)))
                }
              >
                预览收录 · {chosen.length}
                <ArrowRight />
              </button>
            </div>
            {rows.map((x) => (
              <label key={x.id} className="feedLine">
                <input
                  type="checkbox"
                  checked={chosen.includes(x.id)}
                  onChange={(e) =>
                    setChosen(
                      e.target.checked
                        ? [...chosen, x.id]
                        : chosen.filter((i) => i !== x.id),
                    )
                  }
                />
                <div>
                  <Meta x={x} />
                  <h3>
                    {x.title}{" "}
                    {byId.has(x.id) && <span className="badge">已收录</span>}
                  </h3>
                  <p>{x.summary}</p>
                </div>
              </label>
            ))}
          </>
        ) : (
          <Empty>没有可读取的条目</Empty>
        ))}
    </>
  );
}
