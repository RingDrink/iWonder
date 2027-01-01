// A link to a programme is not a story. Use the publisher's signals, not
// isolated words like "podcast" in the middle of an article.
function mediaPage(url = "", title = "", body = "") {
  let path;
  try {
    const u = new URL(url);
    if (
      /^(?:www\.)?(?:youtu\.be|youtube\.com|podcasts\.apple\.com|xiaoyuzhoufm\.com)$/.test(
        u.hostname,
      ) ||
      (u.hostname === "open.spotify.com" &&
        /^\/(?:intl-[a-z]+\/)?(?:episode|show)\//i.test(u.pathname)) ||
      (/^(?:www\.)?ximalaya\.com$/.test(u.hostname) &&
        /^\/(?:sound|album)\//.test(u.pathname))
    )
      return true;
    path = u.pathname;
  } catch {
    path = "";
  }
  return (
    /\/(?:sounds\/(?:play|live)|videos|podcasts?|audio\/play|gdc-side-quest-[^/]+)(?:\/|$)|\.(?:mp3|m4a|mp4|webm|ogg|opus|m3u8)$/i.test(
      path,
    ) ||
    /^(?:podcast|video|listen|watch)\s*[:|｜]|^(?:播客|音频|视频)\s*[·｜|：:]/i.test(
      title,
    ) ||
    /^(?:download the .{0,50}podcast\b|in this episode\b|listen (?:now|to this (?:podcast|episode))\b|收听本期播客|本期播客[，：])/i.test(
      body.trimStart(),
    ) ||
    (body.length < 4000 &&
      /(?:^|\n)About the [^\n]{0,80} Podcast\s*(?:\n|$)/i.test(body))
  );
}
function programme(x) {
  return (
    x.id.startsWith("feed-") &&
    (["音频介绍", "视频介绍", "节目介绍"].includes(x.reading?.format) ||
      mediaPage(x.url, x.title, x.body))
  );
}
function recommendable(x) {
  return (
    !x.id.startsWith("feed-") ||
    (!programme(x) &&
      x.reading?.format !== "仅摘要" &&
      !/^(?:We['’]re hiring\b|(?:Author|Publisher) Correction:|我们正在招聘|(?:作者|出版商)更正[：:])/i.test(
        x.reading?.originalTitle || x.title,
      ) &&
      !/^(?:此来源仅提供标题。请打开来源查看原文。|https?:\/\/\S+|(?:read more|continue reading|阅读全文|查看原文)[.…→ ]*)$/i.test(
        x.body?.trim(),
      ))
  );
}
module.exports = { mediaPage, programme, recommendable };
