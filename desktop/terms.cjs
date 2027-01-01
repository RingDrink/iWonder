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
  let body = x.body.trimEnd();
  for (const [label, value] of [
    ["报道日期", x.date],
    ["原文", x.url],
    ["来源", x.source],
  ]) {
    if (!body.endsWith(value)) body = body.replace(/[。；;.]$/u, "").trimEnd();
    if (!body.endsWith(value)) return x;
    body = body.slice(0, -value.length).trimEnd();
    if (!/[：:]$/.test(body)) return x;
    body = body.slice(0, -1).trimEnd();
    if (!body.endsWith(label)) return x;
    body = body.slice(0, -label.length).trimEnd();
  }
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
  // Legacy generated cards sometimes name an ordinary carrier of a concept.
  // Prefer the independently defined core only for inferred links.
  for (const card of items) {
    if (
      card.kind !== "concept" ||
      !card.source?.startsWith("AI · ") ||
      !card.id.startsWith("term-")
    )
      continue;
    const title = card.title.toLowerCase();
    const core = title.replace(
      /(?:运输船|船|车辆|厂商|供应商|生产商|制造商|公司|工厂)$/u,
      "",
    );
    if (
      core !== title &&
      core.length >= 3 &&
      terms.get(core) &&
      terms.get(core) !== card.id &&
      terms.get(title) === card.id &&
      card.summary?.toLowerCase().includes(core)
    )
      terms.delete(title);
  }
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
