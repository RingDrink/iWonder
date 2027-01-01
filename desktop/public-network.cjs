const { isIP, BlockList } = require("node:net"),
  https = require("node:https"),
  dns = require("node:dns/promises");
const presetUrls = new Set(
  require("./feed-presets.json").map(([, url]) => url),
);
// Publisher pages and media may use different subdomains. Aggregator links
// never grant a new domain access to the reserved address range.
const publisherDomains = [
  ...[...presetUrls].map((url) => new URL(url).hostname.replace(/^www\./, "")),
  "news.ycombinator.com",
  "floodlightnews.org",
  "aeon.co",
  "aeonmedia.co",
  "smithsonianmag.com",
  "thisiscolossal.com",
  "archdaily.com",
  "adsttc.com",
  "gamedeveloper.com",
  "eu-images.contentstack.com",
  "nature.com",
  "media.springernature.com",
];
// Only these exact feed endpoints may use a mapped address. In particular,
// FeedBurner hosts unrelated publishers on the same domain.
const mappedFeeds = new Set([
  "https://aeon.co/feed.rss",
  "https://www.smithsonianmag.com/rss/latest_articles/",
  "https://www.thisiscolossal.com/feed/",
  "https://feeds.feedburner.com/Archdaily",
  "https://www.gamedeveloper.com/rss.xml",
  "https://www.nature.com/nature.rss",
]);
const special = new BlockList();
for (const [address, bits] of [
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["3fff::", 20],
])
  special.addSubnet(address, bits, "ipv6");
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
function safeAddress(ip, host, href, article = false) {
  if (isIP(ip) === 6)
    return (
      /^[23][a-f0-9]{3}:/i.test(ip) &&
      !ip.includes("%") &&
      !special.check(ip, "ipv6")
    );
  if (isIP(ip) !== 4) return false;
  const [a, b, c] = ip.split(".").map(Number);
  // Some Mac network extensions map public hostnames into the benchmark range.
  // Accept these only for known publishers, with normal TLS hostname checks.
  if (a === 198 && (b === 18 || b === 19))
    return (
      presetUrls.has(href) ||
      (!article && mappedFeeds.has(href)) ||
      (article && host === "th-thumbnailer.cdn-si-edu.com") ||
      (article &&
        publisherDomains.some(
          (domain) => host === domain || host.endsWith("." + domain),
        )) ||
      /(^|\.)(blog\.google|googleapis\.com|techcrunch\.com|zaobao\.com(\.sg)?|zbstatic5\.com|bbc\.com|bbci\.co\.uk|ithome\.com|gcores\.com|gamesindustry\.biz|gnwcdn\.com|openai\.com|the-decoder\.com|anthropic\.com|claude\.com|ctfassets\.net|gcores\.com\.cn|wordpress\.com|theverge\.com|github\.com|githubassets\.com)$/i.test(
        host,
      )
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
async function publicResponse(u, signal, accept, article = false) {
  const answers = await dns.lookup(u.hostname, { all: true });
  signal.throwIfAborted();
  const selected =
    answers.find(
      (x) =>
        x.family === 4 && safeAddress(x.address, u.hostname, u.href, article),
    ) ||
    answers.find((x) => safeAddress(x.address, u.hostname, u.href, article));
  if (!selected) throw Error("不支持的网络地址");
  // Pin the checked address while keeping the hostname for TLS verification.
  const { address, family } = selected;
  return new Promise((resolve, reject) =>
    https
      .get(
        u,
        {
          agent: false,
          signal,
          family,
          lookup: (_h, _o, cb) => cb(null, address, family),
          headers: {
            Accept: accept,
            "Accept-Encoding": "identity",
            "User-Agent": article
              ? "iWonder (article reader)"
              : "iWonder (RSS reader)",
          },
        },
        resolve,
      )
      .on("error", reject),
  );
}
module.exports = { target, safeAddress, publicResponse };
