const { extract } = require("./article.cjs");
const { recommendable } = require("./editorial.cjs");
const { plain } = require("./feeds.cjs");
const fs = require("node:fs"),
  path = require("node:path"),
  { createHash } = require("node:crypto");
const hash = (text) => createHash("sha256").update(text).digest("hex");
const keyOf = (x) => hash(JSON.stringify([x.id, x.url, x.body]));
// Older RSS imports can contain multi-kilobyte <img> tags or a copy of
// the site menu. Compare actual prose rather than the size of the payload.
function substantial(body, original) {
  const min = /[\u3400-\u9fff]{3}/.test(body) ? 100 : 270;
  const prose = plain(original)
    .split(/\n+/)
    .filter((p) => p.length >= 50)
    .join("");
  return body.length >= min && body.length >= prose.length * 0.8;
}
// The renderer supports animated GIF and WebP even on systems whose
// nativeImage decoder only recognises PNG and JPEG.
function dimensions(bytes, type, nativeImage) {
  if (type === "gif") {
    return { width: bytes.readUInt16LE(6), height: bytes.readUInt16LE(8) };
  }
  if (type === "webp") {
    switch (bytes.toString("ascii", 12, 16)) {
      case "VP8X":
        return {
          width: bytes.readUIntLE(24, 3) + 1,
          height: bytes.readUIntLE(27, 3) + 1,
        };
      case "VP8 ":
        return {
          width: bytes.readUInt16LE(26) & 0x3fff,
          height: bytes.readUInt16LE(28) & 0x3fff,
        };
      case "VP8L": {
        const size = bytes.readUInt32LE(21);
        return {
          width: (size & 0x3fff) + 1,
          height: ((size >> 14) & 0x3fff) + 1,
        };
      }
      default:
        return { width: 0, height: 0 };
    }
  }
  return nativeImage?.createFromBuffer(bytes).getSize() || {};
}
function library(dir, { get = require("./covers.cjs").get, nativeImage } = {}) {
  const loaded = new Map(),
    pending = new Map(),
    thumbnails = new Map(),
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
    const {
      title,
      summary,
      body,
      translation,
      figures,
      format,
      credit,
      roles,
    } = v;
    return {
      ...x,
      title: title || x.title,
      summary: summary || x.summary,
      body,
      translation,
      reading: {
        key,
        figures,
        format,
        credit,
        roles,
        originalTitle: x.title,
        // The renderer only needs the gaps in the layout, never their URLs.
        gaps: v.remaining?.map(({ after, slot, alt }) => ({
          after,
          slot,
          alt,
        })),
      },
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
  async function image({ key, index, thumbnail = false }) {
    const fig = active.get(key)?.figures?.[index];
    if (
      !fig ||
      !Number.isInteger(index) ||
      !/^[a-f0-9]{64}$/.test(fig.hash) ||
      !["jpeg", "png", "gif", "webp"].includes(fig.type)
    )
      return null;
    try {
      if (thumbnail && thumbnails.has(fig.hash))
        return thumbnails.get(fig.hash);
      const bytes = await fs.promises.readFile(path.join(dir, fig.hash));
      if (active.get(key)?.figures?.[index]?.hash !== fig.hash) return null;
      if (thumbnail && nativeImage) {
        const img = nativeImage.createFromBuffer(bytes);
        const { width, height } = img.getSize();
        if (width && height) {
          const small =
            Math.max(width, height) > 420
              ? img.resize(width > height ? { width: 420 } : { height: 420 })
              : img;
          const data =
            "data:image/jpeg;base64," + small.toJPEG(82).toString("base64");
          if (thumbnails.size >= 80)
            thumbnails.delete(thumbnails.keys().next().value);
          thumbnails.set(fig.hash, data);
          return data;
        }
      }
      return "data:image/" + fig.type + ";base64," + bytes.toString("base64");
    } catch {
      return null;
    }
  }
  async function save(x, data, images, allow = () => true) {
    await fs.promises.mkdir(dir, { recursive: true, mode: 0o700 });
    const figures = [...(data.figures || [])];
    const seen = new Set(figures.map((f) => f.hash));
    for (const {
      bytes,
      after,
      type,
      alt,
      width,
      height,
      credit,
      slot,
    } of images) {
      const digest = hash(bytes);
      if (seen.has(digest)) continue;
      seen.add(digest);
      await fs.promises.writeFile(path.join(dir, digest), bytes, {
        mode: 0o600,
      });
      figures.push({
        after,
        type,
        alt,
        hash: digest,
        width,
        height,
        credit,
        slot,
        size: bytes.length,
      });
    }
    if (data.figures) figures.sort((a, b) => a.slot - b.slot);
    const key = keyOf(x),
      entry = { ...data, figures };
    const temp = file(key) + ".partial";
    try {
      await fs.promises.writeFile(temp, JSON.stringify(entry), { mode: 0o600 });
      if (!allow()) throw Error("订阅已变更");
      await fs.promises.rename(temp, file(key));
      loaded.set(key, entry);
    } catch (e) {
      await fs.promises.rm(temp, { force: true });
      throw e;
    }
  }
  function typeOf(bytes) {
    if (bytes.subarray(0, 3).toString("hex") === "ffd8ff") return "jpeg";
    if (bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a")
      return "png";
    if (
      bytes.toString("ascii", 0, 4) === "RIFF" &&
      bytes.toString("ascii", 8, 12) === "WEBP"
    )
      return "webp";
    if (/^GIF8[79]a/.test(bytes.toString("ascii", 0, 6)) && bytes.length >= 10)
      return "gif";
  }
  async function download(x, allow, onText) {
    if (!allow()) throw Error("此条目不是公开订阅");
    const current = load(x);
    const signal = AbortSignal.timeout(30000);
    if (
      current.reading &&
      (current.reading.gaps?.length || current.reading.format !== "仅摘要")
    ) {
      const cached = loaded.get(keyOf(x));
      if (cached.remaining?.length)
        await downloadFigures(x, cached, allow, signal);
      return;
    }
    const page = await get(x.url, "article", signal);
    if (!allow()) throw Error("订阅已变更");
    const { ps, imgs, video, restricted, incomplete, roles, publicIntro } =
      extract(page.bytes.toString(), page.url);
    const body = ps.join("\n\n");
    const keepIntro =
      publicIntro && !current.reading && body.length > plain(x.body).length;
    if (
      video ||
      restricted ||
      (incomplete && !keepIntro) ||
      !ps.length ||
      !substantial(body, x.body)
    ) {
      // A preview is still searchable. Never replace a complete RSS payload
      // with the login page, a player description or a clipped web article.
      if (!current.reading && (video || publicIntro || x.body.length < 600)) {
        await save(
          x,
          { body: x.body, format: video ? "节目介绍" : "仅摘要" },
          [],
          allow,
        );
        return;
      }
      throw Error("来源没有提供更完整的正文，已保留订阅内容。");
    }
    if (body.length > 120000) throw Error("正文过长，请在来源网站阅读");
    // Commit missing positions with the text. If the app quits before the
    // last image arrives, reopening can resume without replacing the text.
    const data = {
      body,
      roles,
      format: keepIntro ? "仅摘要" : "原文",
      remaining: imgs.map(([after, url, alt, credit], slot) => ({
        after,
        url,
        alt,
        credit,
        slot,
      })),
    };
    await save(x, data, [], allow);
    if (!imgs.length) return;
    onText?.();
    await downloadFigures(x, data, allow, signal);
  }
  async function downloadFigures(x, data, allow, signal) {
    // A slow CDN should neither delay the text nor reorder its illustrations.
    const images = [];
    const remaining = [...data.remaining];
    let total = (data.figures || []).reduce((n, f) => n + f.size, 0),
      cursor = 0;
    async function worker() {
      while (
        cursor < remaining.length &&
        !signal.aborted &&
        total < 12000000 &&
        allow()
      ) {
        const i = cursor++;
        const { after, url, alt, credit, slot } = remaining[i];
        try {
          const { bytes } = await get(url, "illustration", signal);
          // A permanently unsupported or oversized asset isn't retryable.
          remaining[i] = null;
          const type = typeOf(bytes);
          if (!type || total + bytes.length > 12000000) continue;
          const { width, height } = dimensions(bytes, type, nativeImage);
          if (
            width !== undefined &&
            (Math.max(width, height) < 150 ||
              Math.min(width, height) < 30 ||
              width * height > 25000000)
          )
            continue;
          total += bytes.length;
          images[i] = { after, bytes, type, alt, width, height, credit, slot };
        } catch {
          // Missing images never invalidate a readable article.
        }
      }
    }
    await Promise.all([worker(), worker(), worker()]);
    if (!allow()) throw Error("订阅已变更");
    const failed = total >= 12000000 ? [] : remaining.filter(Boolean);
    if (failed.length !== remaining.length)
      await save(
        x,
        { ...data, remaining: failed.length ? failed : undefined },
        images.filter(Boolean),
        allow,
      );
  }
  async function fetchArticle(x, allow, onText) {
    const key = keyOf(x);
    if (!pending.has(key)) {
      pending.set(
        key,
        download(x, allow, onText).finally(() => pending.delete(key)),
      );
    }
    return pending.get(key);
  }
  function recommend(x) {
    return !x.id.startsWith("feed-") || recommendable(load(x));
  }
  return { decorate, image, save, fetchArticle, recommend };
}
module.exports = { extract, library };
