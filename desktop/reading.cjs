const { parse } = require("parse5");
const { candidates } = require("./covers.cjs");
const { target } = require("./public-network.cjs");
function extract(html, url) {
  const tree = parse(html);
  const attr = (n, k) => n.attrs?.find((a) => a.name === k)?.value || "";
  const cls = (n) => attr(n, "class").split(/\s+/);
  const host = new URL(url).hostname;
  const roots = [],
    fallback = [];
  function scan(n, level = 0) {
    if (
      level > 110 ||
      /^(nav|footer|script|style|aside|template|noscript|form|button|iframe|svg)$/.test(
        n.tagName,
      )
    )
      return;
    if (
      cls(n).some((c) =>
        [
          "article-content",
          "ArticleBase-BodyContent",
          "entry-content",
          "c-article-body",
          "afd-post-content",
        ].includes(c),
      ) ||
      attr(n, "id") === "article" ||
      (cls(n).includes("post__content") && cls(n).includes("wysiwyg"))
    ) {
      roots.push(n);
      return;
    }
    if (n.tagName === "article" || cls(n).includes("c-article-main-column"))
      fallback.push(n);
    for (const child of n.childNodes || []) scan(child, level + 1);
  }
  scan(tree);
  const ps = [],
    imgs = [],
    seen = new Set();
  let stopped = false,
    restricted = false;
  const skip = (n) =>
    /^(script|style|nav|header|footer|aside|iframe|button|form|svg|template|noscript|audio)$/.test(
      n.tagName,
    ) ||
    attr(n, "aria-hidden") === "true" ||
    cls(n).some((c) =>
      /^(no-pagemarks|pullquote|related|advertisement|newsletter|social-share|Contributors-|article-meta|c-ad__|c-article-share|c-article-references|c-article-supplementary|comments__|newsletter-|article-block__citation|article-block__reuse|wp-block-buttons)/i.test(
        c,
      ),
    );
  function words(n, d = 0) {
    if (d > 110 || skip(n)) return "";
    if (n.nodeName === "#text") return n.value;
    if (n.tagName === "br") return " ";
    return (n.childNodes || []).map((c) => words(c, d + 1)).join("");
  }
  function photo(u, alt, pos) {
    if (!u || imgs.length >= 36 || /\.svg(?:\?|$)/i.test(u)) return;
    try {
      const src = target(new URL(u, url)).href;
      if (
        seen.has(src) ||
        /avatar|logo|placeholder|tracking|pixel\.gif|favicon/i.test(src)
      )
        return;
      seen.add(src);
      imgs.push([pos, src, alt.slice(0, 350)]);
    } catch {}
  }
  function visit(n, d = 0, inside = false) {
    if (stopped || d > 110 || skip(n)) return;
    if (n.tagName === "img")
      photo(attr(n, "data-src") || attr(n, "src"), attr(n, "alt"), ps.length);
    const block =
      !inside &&
      /^(p|h2|h3|h4|figcaption|li|blockquote)$/.test(n.tagName) &&
      !(n.childNodes || []).some((c) => c.tagName === "p");
    if (block) {
      const s = words(n).replace(/\s+/g, " ").trim();
      if (/^Did you know\?$/.test(s) && host === "www.archdaily.com") {
        stopped = true;
        return;
      }
      if (
        /^access options$|^subscribe to (read|continue)|^this is a preview of subscription content/i.test(
          s,
        )
      ) {
        restricted = stopped = true;
        return;
      }
      if (
        /^(Related topics|More on this story|References|Supplementary information|Rights and permissions|About the Author|Cite this work|Reuse this work freely|Author information|Comments|Latest on:)$/i.test(
          s,
        )
      ) {
        stopped = true;
        return;
      }
      if (
        s &&
        !/^(Email|Bluesky|Facebook|LinkedIn|Reddit|Whatsapp|X)$/.test(s) &&
        !/^\+ \d+$|^Share$/.test(s) &&
        s !== ps.at(-1) &&
        !/^Advertisement$|^Listen to this essay|^Sign up for |^Follow .{1,40} on (Twitter|Instagram)/i.test(
          s,
        )
      )
        ps.push(s);
    }
    for (const c of n.childNodes || []) visit(c, d + 1, inside || block);
  }
  for (const n of roots.length ? roots : fallback.slice(0, 1)) visit(n);
  if (!imgs.length || host === "aeon.co" || host.includes("nasa.gov"))
    photo(candidates(html, url)[0], "", 0);
  const video = /\/(videos|sounds)\//.test(url);
  return { ps, imgs, video, restricted };
}
module.exports = { extract };

const fs = require("node:fs"),
  path = require("node:path"),
  { createHash } = require("node:crypto");
const hash = (text) => createHash("sha256").update(text).digest("hex");
const keyOf = (x) => hash(JSON.stringify([x.id, x.url, x.body]));
function library(dir) {
  const loaded = new Map(),
    active = new Map();
  const file = (key) => path.join(dir, key + ".json");
  function load(x) {
    if (!x.url && x.kind !== "article") return x;
    const key = keyOf(x);
    if (!loaded.has(key)) {
      try {
        loaded.set(key, JSON.parse(fs.readFileSync(file(key), "utf8")));
      } catch {
        loaded.set(key, null);
      }
    }
    const v = loaded.get(key);
    if (!v || !Array.isArray(v.figures) || typeof v.body !== "string") return x;
    const { title, summary, body, translation, figures, format, credit } = v;
    return {
      ...x,
      title: title || x.title,
      summary: summary || x.summary,
      body,
      translation,
      reading: { key, figures, format, credit, originalTitle: x.title },
    };
  }
  function decorate(items) {
    active.clear();
    return items.map((x) => {
      const row = load(x);
      if (row.reading) active.set(row.reading.key, row.reading);
      return row;
    });
  }
  async function image({ key, index }) {
    const fig = active.get(key)?.figures?.[index];
    if (
      !fig ||
      !Number.isInteger(index) ||
      !/^[a-f0-9]{64}$/.test(fig.hash) ||
      !["jpeg", "png", "gif", "webp"].includes(fig.type)
    )
      return null;
    try {
      return (
        "data:image/" +
        fig.type +
        ";base64," +
        (await fs.promises.readFile(path.join(dir, fig.hash))).toString(
          "base64",
        )
      );
    } catch {
      return null;
    }
  }
  async function save(x, data, images) {
    await fs.promises.mkdir(dir, { recursive: true, mode: 0o700 });
    const figures = [];
    for (const { bytes, after, type, alt, width, height } of images) {
      const digest = hash(bytes);
      await fs.promises.writeFile(path.join(dir, digest), bytes, {
        mode: 0o600,
      });
      figures.push({ after, type, alt, hash: digest, width, height });
    }
    const key = keyOf(x),
      entry = { ...data, figures };
    await fs.promises.writeFile(file(key), JSON.stringify(entry), {
      mode: 0o600,
    });
    loaded.set(key, entry);
  }
  async function fetchArticle(x, allow) {
    const { get } = require("./covers.cjs");
    if (!allow()) throw Error("此条目不是公开订阅");
    const signal = AbortSignal.timeout(30000);
    const page = await get(x.url, "article", signal);
    const { ps, imgs, video, restricted } = extract(
      page.bytes.toString(),
      page.url,
    );
    if (
      restricted ||
      !ps.length ||
      (!video && ps.join("").length < Math.max(270, x.body.length * 0.8))
    )
      throw Error("来源只提供预览，或未识别到文章正文。请查看原网页。");
    imgs.sort((a, b) => a[0] - b[0]);
    const body = ps.join("\n\n");
    if (body.length > 120000) throw Error("正文过长，请在来源网站阅读");
    const images = [];
    let total = 0;
    for (const [after, url, alt] of imgs) {
      if (!allow() || signal.aborted || total >= 12000000) break;
      try {
        const { bytes } = await get(url, "image", signal);
        const type =
          bytes.subarray(0, 3).toString("hex") === "ffd8ff"
            ? "jpeg"
            : bytes.toString("ascii", 1, 4) === "PNG"
              ? "png"
              : bytes.toString("ascii", 8, 12) === "WEBP"
                ? "webp"
                : null;
        if (type) {
          images.push({ after, bytes, type, alt });
          total += bytes.length;
        }
      } catch {}
    }
    if (!allow()) throw Error("订阅已变更");
    await save(
      x,
      {
        body,
        format: x.url.includes("/sounds/")
          ? "音频介绍"
          : video
            ? "视频介绍"
            : "原文",
      },
      images,
    );
  }
  return { decorate, image, save, fetchArticle };
}
module.exports.library = library;
