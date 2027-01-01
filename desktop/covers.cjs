const fs = require("node:fs/promises"),
  path = require("node:path"),
  https = require("node:https"),
  dns = require("node:dns/promises"),
  { isIP } = require("node:net"),
  { createHash } = require("node:crypto"),
  { decode } = require("he");
function target(input) {
  const u = new URL(input);
  if (
    u.protocol !== "https:" ||
    u.username ||
    u.password ||
    u.port ||
    u.href.length > 2048 ||
    isIP(u.hostname) ||
    !u.hostname.includes(".") ||
    /\.(local|localhost|internal|home|lan)\.?$/i.test(u.hostname)
  )
    throw Error("非公开新闻地址");
  return u;
}
function safeAddress(ip, host) {
  if (isIP(ip) !== 4) return false;
  const [a, b, c] = ip.split(".").map(Number);
  // Some Mac network extensions map public hostnames into the benchmark range.
  // Accept these only for known publishers, with normal TLS hostname checks.
  if (a === 198 && (b === 18 || b === 19))
    return /(^|\.)(blog\.google|googleapis\.com|techcrunch\.com|zaobao\.com(\.sg)?|zbstatic5\.com|bbc\.com|bbci\.co\.uk|ithome\.com|gcores\.com|gamesindustry\.biz|gnwcdn\.com|openai\.com|the-decoder\.com|anthropic\.com|claude\.com|ctfassets\.net|gcores\.com\.cn|wordpress\.com|theverge\.com|github\.com|githubassets\.com)$/i.test(
      host,
    );
  return !(
    [0, 10, 127].includes(a) ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || b === 0 || (b === 88 && c === 99))) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113)
  );
}
async function get(input, kind, signal, hops = 0) {
  const u = target(input);
  const { address } = await dns.lookup(u.hostname, { family: 4 });
  if (!safeAddress(address, u.hostname)) throw Error("不支持的网络地址");
  const res = await new Promise((resolve, reject) =>
    https
      .get(
        u,
        {
          agent: false,
          signal,
          family: 4,
          lookup: (_h, _o, cb) => cb(null, address, 4),
          headers: {
            Accept:
              kind === "html" ? "text/html" : "image/jpeg,image/png,image/webp",
            "Accept-Encoding": "identity",
          },
        },
        resolve,
      )
      .on("error", reject),
  );
  const type = res.headers["content-type"] || "";
  if (
    res.statusCode >= 300 &&
    res.statusCode < 400 &&
    res.headers.location &&
    hops < 3
  ) {
    res.destroy();
    return get(new URL(res.headers.location, u), kind, signal, hops + 1);
  }
  if (
    res.statusCode !== 200 ||
    !(kind === "html" ? /^text\/html\b/i : /^image\/(jpeg|png|webp)\b/i).test(
      type,
    )
  ) {
    res.destroy();
    throw Error("无可用图片");
  }
  let size = 0;
  const chunks = [];
  for await (const b of res) {
    size += b.length;
    if (size > (kind === "html" ? 1500000 : 6000000)) throw Error("资源过大");
    chunks.push(b);
    if (kind === "html" && /<\/head>/i.test(b.toString())) break;
  }
  return { bytes: Buffer.concat(chunks), url: u.href };
}
function candidates(html, base) {
  const urls = [];
  function add(value) {
    if (
      typeof value !== "string" ||
      !value.trim() ||
      /default|logo|favicon|placeholder|avatar/i.test(value)
    )
      return;
    try {
      urls.push(target(new URL(decode(value), base)).href);
    } catch {}
  }
  for (const [tag] of html
    .replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .matchAll(/<meta\s[^>]{1,5000}>/gi)) {
    const attrs = Object.fromEntries(
      [
        ...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g),
      ].map(([, k, a, b, c]) => [k.toLowerCase(), a ?? b ?? c]),
    );
    if (
      /^(og:image(:url|:secure_url)?|twitter:image(:src)?)$/i.test(
        attrs.property || attrs.name,
      )
    )
      add(attrs.content);
  }
  for (const [, source] of html.matchAll(
    /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    try {
      const root = JSON.parse(source);
      for (const node of [root].flat().flatMap((x) => x?.["@graph"] || [x])) {
        if (
          ![node?.["@type"]]
            .flat()
            .some((t) =>
              /^(NewsArticle|Article|BlogPosting|ReportageNewsArticle|WebPage)$/.test(
                t,
              ),
            )
        )
          continue;
        for (const img of [node.image].flat())
          add(img?.url || img?.contentUrl || img);
      }
    } catch {}
  }
  return [...new Set(urls)].slice(0, 3);
}
async function fetchPhoto(url, signal) {
  const page = await get(url, "html", signal);
  for (const link of candidates(page.bytes.toString(), page.url)) {
    try {
      const { bytes } = await get(link, "image", signal);
      const image = require("electron").nativeImage.createFromBuffer(bytes);
      const { width, height } = image.getSize();
      if (width < 350 || height < 165 || width * height > 25000000) continue;
      return (width > 1100 ? image.resize({ width: 1100 }) : image).toJPEG(84);
    } catch {}
  }
}
function covers(dir, download = fetchPhoto) {
  const pending = new Map(),
    miss = new Map();
  let active = 0;
  const waiting = [];
  async function read(url, allow) {
    const key = createHash("sha256").update(url).digest("hex"),
      file = path.join(dir, key + ".jpg");
    try {
      return await fs.readFile(file);
    } catch {}
    if (!allow() || miss.get(key) > Date.now()) return null;
    // Only approved public news URLs reach the queue, once per URL via pending.
    if (active >= 4) await new Promise((resolve) => waiting.push(resolve));
    active++;
    try {
      if (!allow()) return null;
      const bytes = await download(url, AbortSignal.timeout(12000));
      if (!bytes?.length) throw Error("无配图");
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(file, bytes, { mode: 0o600 });
      return bytes;
    } catch {
      miss.set(key, Date.now() + 86400000);
      return null;
    } finally {
      active--;
      waiting.shift()?.();
    }
  }
  return async (url, allow) => {
    if (typeof url !== "string" || url.length > 2048) return null;
    if (!pending.has(url))
      pending.set(
        url,
        read(url, allow).finally(() => pending.delete(url)),
      );
    const data = await pending.get(url);
    return data ? "data:image/jpeg;base64," + data.toString("base64") : null;
  };
}
module.exports = { target, safeAddress, candidates, covers, get };
