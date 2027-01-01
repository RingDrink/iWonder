const names = (x) =>
  [x.title, x.english, ...(x.aliases || [])]
    .filter((s) => s?.trim().length > 1)
    .map((s) => s.trim().toLowerCase());
function contains(text, term) {
  let i = text.indexOf(term);
  while (i >= 0) {
    if (
      !(/^[a-z]/.test(term) && /[a-z]/.test(text[i - 1] || "")) &&
      !(/[a-z]$/.test(term) && /[a-z]/.test(text[i + term.length] || ""))
    )
      return true;
    i = text.indexOf(term, i + 1);
  }
  return false;
}
// Only remove a trailing credit when the reader already has all three fields.
function readingCopy(x) {
  if (!x.source || !x.url || !x.date) return x;
  const suffix = `来源：${x.source}。原文：${x.url}。报道日期：${x.date}。`;
  const raw = x.body.trimEnd();
  if (!raw.endsWith(suffix)) return x;
  const body = raw.slice(0, -suffix.length).trimEnd();
  return body ? { ...x, body } : x;
}
// Leave submitted records intact for deduplication and sync.
function linkNews(items) {
  const terms = new Map();
  for (const item of items)
    if (item.kind === "concept")
      for (const term of names(item))
        terms.set(
          term,
          terms.has(term) && terms.get(term) !== item.id ? null : item.id,
        );
  const sorted = [...terms]
    .filter(([, id]) => id)
    .sort(([a], [b]) => b.length - a.length);
  return items.map((item) => {
    if (item.kind !== "event") return item;
    const x = readingCopy(item);
    if (x.links.length >= 4) return x;
    const text = (
        x.title +
        " " +
        x.summary +
        " " +
        x.body.replace(/https?:\/\/\S+/g, "")
      ).toLowerCase(),
      links = new Set(x.links);
    let rest = text;
    for (const [term, id] of sorted) {
      if (!contains(rest, term)) continue;
      links.add(id);
      rest = rest.replaceAll(term, " ");
      if (links.size >= 4) break;
    }
    return links.size === x.links.length ? x : { ...x, links: [...links] };
  });
}
module.exports = { linkNews, names, contains };
