const { parse } = require("parse5");
const { candidates } = require("./covers.cjs");
const { target } = require("./public-network.cjs");
const { mediaPage } = require("./editorial.cjs");
function extract(html, url) {
  const tree = parse(html);
  const attr = (n, k) => n.attrs?.find((a) => a.name === k)?.value || "";
  const cls = (n) => attr(n, "class").split(/\s+/);
  const host = new URL(url).hostname;
  const roots = [],
    main = [],
    fallback = [];
  let gatedSection = false,
    episode = false;
  function scan(n, level = 0) {
    if (n.tagName === "script" && attr(n, "type") === "application/ld+json") {
      try {
        const root = JSON.parse(n.childNodes[0].value);
        for (const article of [root].flat()) {
          // Don't drop articles just because an audio player is embedded.
          if (
            [article?.["@type"]]
              .flat()
              .some((t) => /^(PodcastEpisode|RadioEpisode|TVEpisode)$/.test(t))
          )
            episode = true;
          if (
            /^(?:www\.)?archdaily\.com$/.test(host) &&
            article?.isAccessibleForFree === true &&
            [article.hasPart]
              .flat()
              .some(
                (part) =>
                  part?.isAccessibleForFree === false &&
                  part.cssSelector === ".gated-content",
              )
          )
            gatedSection = true;
        }
      } catch {}
    }
    if (
      level > 110 ||
      cls(n).includes("gated-content") ||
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
          "standardFontSize",
          "syndicate",
          "p_mainnew",
          "articleWrap",
        ].includes(c),
      ) ||
      (attr(n, "id") === "paragraph" && cls(n).includes("post_content")) ||
      (host.endsWith(".noaa.gov") &&
        cls(n).includes("span8") &&
        cls(n).includes("pad5")) ||
      attr(n, "itemprop") === "articleBody" ||
      (n.tagName === "section" && cls(n).includes("chapter")) ||
      attr(n, "id") === "article" ||
      (cls(n).includes("post__content") && cls(n).includes("wysiwyg"))
    ) {
      roots.push(n);
      return;
    }
    if (n.tagName === "article" || cls(n).includes("c-article-main-column"))
      fallback.push(n);
    if (n.tagName === "main" || attr(n, "role") === "main") main.push(n);
    for (const child of n.childNodes || []) scan(child, level + 1);
  }
  scan(tree);
  const ps = [],
    imgs = [],
    roles = {},
    bylines = new WeakSet(),
    figureIds = new Map(),
    seen = new Set();
  let stopped = false,
    restricted = false,
    placeholder = false,
    incomplete = false;
  const skip = (n) =>
    /^(script|style|nav|header|footer|aside|iframe|button|form|svg|template|noscript|audio|video|dialog)$/.test(
      n.tagName,
    ) ||
    attr(n, "aria-hidden") === "true" ||
    n.attrs?.some((a) => a.name === "hidden") ||
    /^(links|topicList|promoList|byline|metadata|uploaderEmbed|socialEmbed|video|media|eventPromo|advertisement)$/i.test(
      attr(n, "data-block"),
    ) ||
    /^(related-products|content-placeholder)$/.test(attr(n, "id")) ||
    cls(n).some(
      (c) => c === "app-explore-related-subjects" || c === "gated-content",
    ) ||
    (n.tagName === "figure" && cls(n).includes("video")) ||
    cls(n).some((c) =>
      /^(?:widget-related-articles|author-box|in-article-newsletter|tag-list|tougao-user)$/.test(
        c,
      ),
    ) ||
    (host.endsWith("federalreserve.gov") &&
      cls(n).some((c) => /^(article__time|title|releaseTime)$/.test(c))) ||
    cls(n).some((c) =>
      /^(?:visually-hidden|sr-only|thumbs|afd-specs__btn|app-access-wall|article-block__recirc|youtube-video-place|wp-block-button|sharedaddy|license|post__sidebar|interactive|social-share|article-block__donation|play-youtube-video|footnotes)$/.test(
        c,
      ),
    ) ||
    cls(n).some((c) =>
      /^(no-pagemarks|pullquote|related|advertisement|newsletter|social-share|Contributors-|article-meta|c-ad__|c-article-share|c-article-references|c-article-supplementary|comments__|newsletter-|article-block__citation|article-block__reuse|wp-block-buttons)/i.test(
        c,
      ),
    );
  function words(n, d = 0) {
    if (d > 110 || skip(n) || bylines.has(n)) return "";
    if (n.nodeName === "#text") return n.value;
    if (n.tagName === "br") return " ";
    if (attr(n, "data-type") === "footnote-number") return "";
    const value = (n.childNodes || []).map((c) => words(c, d + 1)).join("");
    if (attr(n, "data-test") === "citation-ref" && /^\d+$/.test(value))
      return "[" + value + "]";
    if (
      n.tagName === "a" &&
      value === "[link]" &&
      figureIds.has(attr(n, "href"))
    )
      return "Figure " + figureIds.get(attr(n, "href"));
    if (/^(sup|sub)$/.test(n.tagName) && /^[+\-–−0-9 ]+$/.test(value)) {
      const glyphs = n.tagName === "sup" ? "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁻⁻" : "₀₁₂₃₄₅₆₇₈₉₊₋₋₋";
      return value.replace(
        /[+\-–−0-9]/g,
        (s) => glyphs["0123456789+-–−".indexOf(s)],
      );
    }
    return value;
  }
  function findCredit(n, depth = 0) {
    if (depth > 12 || skip(n)) return "";
    if (
      cls(n).some((c) => c === "credit" || c.endsWith("-StyledFigureCopyright"))
    ) {
      const text = words(n).replace(/\s+/g, " ").trim();
      if (text && text.length <= 350) {
        bylines.add(n);
        return text;
      }
    }
    for (const c of n.childNodes || []) {
      const text = findCredit(c, depth + 1);
      if (text) return text;
    }
    return "";
  }
  function photo(u, alt, pos) {
    if (
      !u ||
      imgs.length >= 36 ||
      /\.svg(?:\?|$)/i.test(u) ||
      /\bQR[ -]?code\b|二维码/i.test(alt)
    )
      return;
    try {
      const src = target(new URL(u, url)).href;
      if (
        seen.has(src) ||
        /avatar|logo|placeholder|tracking|pixel\.gif|favicon|\/spacer\.|\/social_|\/qr[-_]?code/i.test(
          src,
        )
      )
        return;
      seen.add(src);
      imgs.push([pos, src, alt.slice(0, 350)]);
    } catch {}
  }
  function picture(n) {
    const src =
      attr(n, "data-original") ||
      attr(n, "data-lazy-src") ||
      attr(n, "data-src") ||
      attr(n, "src");
    const variants = (attr(n, "data-srcset") || attr(n, "srcset"))
      .split(",")
      .map((s) => s.trim().match(/^(\S+)\s+(\d+)w$/))
      .filter((m) => m && +m[2] <= 2048)
      .sort((a, b) => +b[2] - +a[2]);
    // Preserve the publisher's fallback when the responsive source is invalid.
    const count = imgs.length;
    if (
      variants.length &&
      (+variants[0][2] >= 640 || !src || src.startsWith("data:"))
    )
      photo(variants[0][1], attr(n, "alt"), ps.length);
    if (imgs.length === count) photo(src, attr(n, "alt"), ps.length);
  }
  function visit(n, d = 0, inside = false, role) {
    if (stopped || d > 110) return;
    if (cls(n).includes("app-access-wall")) incomplete = true;
    if (attr(n, "id") === "content-placeholder") placeholder = true;
    if (skip(n)) return;
    if (n.tagName === "figure") {
      const credit = findCredit(n);
      const before = ps.length,
        start = imgs.length;
      for (const child of n.childNodes) visit(child, d + 1, inside, role);
      // A semantic caption may precede its artwork in the source.
      if (roles[before] === "caption" && imgs.length === start + 1)
        imgs[start][0] = before;
      if (credit && imgs.length === start + 1) imgs[start].push(credit);
      if (
        imgs.length === start &&
        /^Table \d+/i.test(ps[before]) &&
        !n.childNodes.some((c) => c.tagName === "table")
      )
        incomplete = true;
      return;
    }
    if (figureIds.has("#" + attr(n, "id"))) {
      // Some textbooks put the caption *before* the image in the DOM.
      // Keep it paired with the image even if a translation adds extra words.
      const children = n.childNodes || [];
      for (const child of children.filter(
        (c) => !cls(c).includes("figcaption"),
      ))
        visit(child, d + 1);
      for (const child of children.filter((c) => cls(c).includes("figcaption")))
        visit(child, d + 1);
      return;
    }
    if (n.tagName === "img") picture(n);
    if (
      n.tagName === "figcaption" ||
      cls(n).some((c) =>
        /^(?:caption|figcaption|wp-caption-text|ContentImage-(?:Caption|Link)|image-caption)$/i.test(
          c,
        ),
      )
    )
      role = "caption";
    else if (cls(n).includes("c-article-section__figure-description"))
      role = "legend";
    else if (
      cls(n).includes("equation") ||
      cls(n).includes("c-article-equation__content")
    )
      role = "equation";
    else if (n.tagName === "li") role = "list";
    else if (n.tagName === "blockquote") role = "quote";
    else if (
      /^h[2-5]$/.test(n.tagName) ||
      (n.tagName === "h1" && attr(n, "data-type") === "title") ||
      cls(n).includes("h2")
    )
      role = "heading";
    const block =
      !inside &&
      (/^(p|dt|dd|pre)$/.test(n.tagName) ||
        (role && /^(div|h[1-5]|figcaption|li|blockquote)$/.test(n.tagName))) &&
      !(n.childNodes || []).some((c) =>
        /^(p|ul|ol|blockquote|figure)$/.test(c.tagName),
      );
    if (block) {
      let s = words(n).replace(/\s+/g, " ").trim();
      const figure = figureIds.get("#" + attr(n.parentNode || {}, "id"));
      if (figure && role === "caption" && s && !/^Fig(?:ure|\.)\s*\d+/i.test(s))
        s = "Figure " + figure + ". " + s;
      if (/^(?:\$\$.*\$\$|\\\(.*\\\))$/.test(s)) {
        role = "equation";
        s = s.slice(2, -2).trim();
      }
      if (
        (/^Did you know\?$/.test(s) && host === "www.archdaily.com") ||
        /^(?:Related Snacks|Related Resources|Interested in learning more|Review Questions|Media Contacts:|Related Content$|Related Information$|Past versions$)/i.test(
          s,
        ) ||
        (host.endsWith("nidcd.nih.gov") && /^For more information/i.test(s)) ||
        (host === "spaceplace.nasa.gov" &&
          s.startsWith("Here’s what the Moon looks like"))
      ) {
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
        /^(相关阅读[：:]?|Related topics|More on this story|References|Supplementary information|Rights and permissions|About the Author|Cite this work|Reuse this work freely|Author information|Comments|Latest on:)$/i.test(
          s,
        )
      ) {
        stopped = true;
        return;
      }
      if (
        s &&
        !(role === "legend" && /^source data$/i.test(s)) &&
        !/^(?:This article contains content provided by |Allow (?:Instagram|TikTok|Facebook|X|YouTube) content\?$)/i.test(
          s,
        ) &&
        !(
          /(?:^|\.)bbc\.(?:co\.uk|com)$/.test(host) &&
          /^(?:Listen to |Follow .{0,60}news on |Read more stories |Go to BBC|Watch: |You can (?:also )?follow |Send your (?:pictures|story)|More on this story)/i.test(
            s,
          )
        ) &&
        !/^(?:\[latexpage\]|\d+ minute listen|Get in touch|Click above to watch|Watch this video for|Did you collaborate on|Get our latest work by|For media inquiries,|For more information, contact |Download PDF here|APOD$|Astronomy Picture of the Day$|Discover the cosmos! Each day|Listen to Newsbeat|Follow BBC |Have you been affected by the issues)/i.test(
          s,
        ) &&
        !/^(Email|Bluesky|Facebook|LinkedIn|Reddit|Whatsapp|X)$/.test(s) &&
        !/^\+ \d+$|^(?:Share|Read more|Download(?: PDF| article)?|Google Scholar|View author publications|Twitter|Your Voice|Show more|Read more science fiction from Nature.*)$/i.test(
          s,
        ) &&
        s !== ps.at(-1) &&
        !/^Advertisement$|^Listen to this essay|^Sign up for |^Follow .{1,40} on (Twitter|Instagram)/i.test(
          s,
        )
      ) {
        if (role) roles[ps.length] = role;
        ps.push(s);
      }
    }
    for (const c of n.childNodes || []) visit(c, d + 1, inside || block, role);
  }
  const primary = roots.length
    ? roots
    : (fallback.length ? fallback : main).slice(0, 1);
  function indexFigures(n, d = 0) {
    if (d > 110 || skip(n)) return;
    if (
      /^fig[-_]/.test(attr(n, "id")) &&
      n.childNodes?.some((c) => cls(c).includes("figcaption"))
    )
      figureIds.set("#" + attr(n, "id"), figureIds.size + 1);
    for (const child of n.childNodes || []) indexFigures(child, d + 1);
  }
  for (const n of primary) indexFigures(n);
  for (const n of primary) {
    if (!cls(n).includes("p_mainnew")) {
      visit(n);
      continue;
    }
    // Older feeds use loose text and anchors separated by <br>, with no <p>.
    let inline = [];
    function flush() {
      if (inline.length) visit({ tagName: "p", childNodes: inline });
      inline = [];
    }
    for (const child of n.childNodes) {
      if (
        /^(?:br|div|p|ul|ol|img|figure|blockquote|h[1-6])$/.test(child.tagName)
      ) {
        flush();
        visit(child);
      } else inline.push(child);
    }
    flush();
  }
  if (!imgs.length || host === "aeon.co")
    photo(candidates(html, url)[0], "", 0);
  if (/^abstract$/i.test(ps[0]) && ps.length <= 2) incomplete = true;
  const video = episode || mediaPage(url, "", ps.join("\n"));
  // A loader alone doesn't mean a paywall. ArchDaily identifies articles
  // with an accessible introduction and a separate gated part in JSON-LD.
  const publicIntro = placeholder && gatedSection && !restricted && !incomplete;
  return {
    ps,
    imgs,
    roles,
    video,
    restricted,
    incomplete: incomplete || publicIntro,
    publicIntro,
  };
}
module.exports = { extract };
