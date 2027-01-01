const { SaxesParser } = require("saxes");
const { decode } = require("he");
const { matchTerms } = require("./collect.cjs");
function plain(s = "") {
  return decode(
    s.replace(/<br\s*\/?>|<\/p>/gi, "\n").replace(/<[^<>]{1,1000}>/g, ""),
  )
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n/g, "\n")
    .trim();
}
const { feedUrl, canonical } = require("./urls.cjs");
function parseFeed(
  xml,
  url,
  topic,
  existing = [],
  getId = (link) =>
    require("node:crypto")
      .createHash("sha256")
      .update(link)
      .digest("hex")
      .slice(0, 24),
) {
  const parser = new SaxesParser();
  const stack = [],
    rows = [];
  let current = null,
    name = "";
  parser.on("doctype", () => {
    throw Error("不支持含 DTD 的订阅源");
  });
  parser.on("opentag", (tag) => {
    const field = tag.name.toLowerCase();
    if (stack.length > 64) throw Error("订阅源结构过深");
    stack.push(field);
    if (field === "item" || field === "entry")
      current = { depth: stack.length };
    else if (
      current &&
      field === "link" &&
      tag.attributes.href &&
      (!tag.attributes.rel || tag.attributes.rel === "alternate")
    )
      current.link = tag.attributes.href;
  });
  function add(text) {
    const key = stack.at(-1);
    if (
      !current &&
      key === "title" &&
      !rows.length &&
      ["channel", "feed"].includes(stack.at(-2))
    )
      name += text;
    if (
      current &&
      stack.length === current.depth + 1 &&
      [
        "title",
        "pubdate",
        "published",
        "updated",
        "dc:date",
        "summary",
        "description",
        "content:encoded",
        "content",
        "link",
        "guid",
      ].includes(key)
    )
      current[key] = (current[key] || "") + text;
  }
  parser.on("text", add);
  parser.on("cdata", add);
  parser.on("closetag", () => {
    if (current && current.depth === stack.length) {
      rows.push(current);
      current = null;
    }
    stack.pop();
  });
  parser.write(xml).close();
  const terms = existing.filter((x) => x.kind === "concept");
  const seen = new Set();
  const items = [];
  for (const r of rows.slice(0, 100)) {
    const title = plain(r.title).slice(0, 120);
    const date = new Date(
      r.pubdate || r.published || r.updated || r["dc:date"],
    );
    if (!title || isNaN(date.getTime()) || !r.link) continue;
    let link;
    try {
      link = feedUrl(new URL(r.link.trim(), url).href);
    } catch {
      continue;
    }
    const stable = canonical(link);
    if (seen.has(stable)) continue;
    seen.add(stable);
    const snippet = plain(r.description || r.summary || r.content || "").slice(
      0,
      4000,
    );
    const full = plain(r["content:encoded"] || r.content || "").slice(0, 60000);
    const body =
      full.length > snippet.length
        ? full
        : snippet || "此来源仅提供标题。请打开来源查看原文。";
    const links = matchTerms(title + " " + body, terms).slice(0, 6);
    items.push({
      id: "feed-" + getId(stable),
      kind: "event",
      title,
      topics: [topic.trim() || "订阅"],
      body,
      summary:
        (snippet || body).slice(0, 140) +
        ((snippet || body).length > 140 ? "…" : ""),
      links,
      source: plain(name).slice(0, 120) || new URL(url).hostname,
      url: link,
      date: date.toLocaleDateString("sv-SE"),
    });
  }
  if (!items.length)
    throw Error("未找到含标题、HTTPS 原文链接和日期的 RSS / Atom 条目");
  return items.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30);
}
async function fetchFeed({ url, topic }, existing) {
  url = feedUrl(url);
  const response = await fetch(url, {
    redirect: "manual",
    signal: AbortSignal.timeout(15000),
    headers: {
      Accept:
        "application/rss+xml, application/atom+xml, application/xml, text/xml",
    },
  }).catch(() => {
    throw Error("订阅源连接失败，请检查网络和地址");
  });
  if (!response.ok)
    throw Error("订阅源返回 " + response.status + "，请使用最终订阅地址");
  const chunks = [];
  let n = 0;
  for await (const chunk of response.body) {
    n += chunk.length;
    if (n > 3000000) throw Error("订阅文件超过 3 MB");
    chunks.push(chunk);
  }
  return parseFeed(
    Buffer.concat(chunks).toString("utf8"),
    url,
    topic,
    existing,
  );
}
module.exports = { parseFeed, fetchFeed, feedUrl, canonical };
