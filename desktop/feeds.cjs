const { SaxesParser } = require("saxes");
const { decode } = require("he");
const { parseFragment } = require("parse5");
const { mediaPage } = require("./editorial.cjs");
const { matchTerms } = require("./collect.cjs");
function plain(s = "") {
  function visit(node, depth) {
    if (
      depth > 64 ||
      /^(?:script|style|iframe|nav|template|svg|noscript|button)$/.test(
        node.tagName,
      )
    )
      return "";
    if (node.nodeName === "#text") return node.value;
    const text = (node.childNodes || [])
      .map((n) => visit(n, depth + 1))
      .join("");
    return /^(?:br|p|div|li|blockquote|h[1-6]|figcaption)$/.test(node.tagName)
      ? "\n" + text + "\n"
      : text;
  }
  return (/<[a-z!]/i.test(s) ? visit(parseFragment(s), 0) : decode(s))
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n\s*/g, "\n\n")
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
    if (!current && (field === "item" || field === "entry"))
      current = { depth: stack.length };
    else if (
      current &&
      (/^(?:itunes:episode|itunes:duration|podcast:transcript)$/.test(field) ||
        ((field === "enclosure" ||
          field === "media:content" ||
          (field === "link" && tag.attributes.rel === "enclosure")) &&
          (/^(?:audio|video)(?:\/|$)/i.test(tag.attributes.type || "") ||
            /^(?:audio|video)$/i.test(tag.attributes.medium || "") ||
            /\.(?:mp3|m4a|mp4|webm|ogg|opus|m3u8)(?:$|[?#])/i.test(
              tag.attributes.url || tag.attributes.href || "",
            ))))
    )
      current.media = true;
    else if (
      current &&
      stack.length === current.depth + 1 &&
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
    // Atom can wrap a real XHTML tree in <content> or <summary>.
    if (
      current &&
      stack.length > current.depth + 1 &&
      /^(?:content|summary|description|content:encoded)$/.test(
        stack[current.depth],
      )
    ) {
      if (
        !stack
          .slice(current.depth + 1)
          .some((k) => /^(?:script|style|nav|iframe|button|svg)$/.test(k))
      ) {
        const outer = stack[current.depth];
        current[outer] = (current[outer] || "") + text;
      }
      return;
    }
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
    if (current && /^(p|br|div|li|h[1-6])$/.test(stack.at(-1))) add("\n");
    if (current && current.depth === stack.length) {
      rows.push(current);
      current = null;
    }
    stack.pop();
  });
  // A stray backspace in a publisher's CDATA should not break every story.
  // Preserve XML whitespace and leave markup, entities and DTD checks to saxes.
  parser
    .write(
      xml.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, " "),
    )
    .close();
  const terms = existing.filter((x) => x.kind === "concept");
  const seen = new Set();
  const items = [];
  let skipped = 0;
  for (const r of rows.slice(0, 100)) {
    if (r.media) {
      skipped++;
      continue;
    }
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
    const snippet = plain(r.description || r.summary || r.content || "").slice(
      0,
      4000,
    );
    const full = plain(r["content:encoded"] || r.content || "").slice(0, 60000);
    const body =
      full.length > snippet.length
        ? full
        : snippet || "此来源仅提供标题。请打开来源查看原文。";
    if (mediaPage(link, title, body)) {
      skipped++;
      continue;
    }
    seen.add(stable);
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
  if (!items.length && skipped)
    throw Error("已跳过音视频节目，未找到可阅读的图文条目");
  if (!items.length)
    throw Error("未找到含标题、HTTPS 原文链接和日期的 RSS / Atom 条目");
  return items.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30);
}
module.exports = { parseFeed, feedUrl, canonical, plain };
