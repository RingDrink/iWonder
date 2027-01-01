const { canonical } = require("./urls.cjs");
const { recommendable } = require("./editorial.cjs");
const { edition, validate } = require("./schema.cjs");
const { scope } = require("./scope.cjs");
function candidates(snapshot, recommend = recommendable) {
  const { items, library } = snapshot;
  const hidden = new Set(library.hidden),
    muted = new Set(library.muted),
    { skip } = scope(snapshot);
  return items
    .filter(
      (x) =>
        x.id.startsWith("feed-") &&
        recommend(x) &&
        x.url &&
        !skip.has(x.id) &&
        !hidden.has(x.id) &&
        !muted.has(x.source),
    )
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""))
    .slice(0, 60);
}
async function digest(snapshot, complete, recommend) {
  const rows = candidates(snapshot, recommend);
  if (!rows.length) throw Error("暂无可精选的订阅，请先填充发现页");
  const input = JSON.stringify({
    interests: snapshot.library.interests,
    preferences: snapshot.library.prefs?.daily || "",
    articles: rows.map(({ id, date, title, summary, source }) => ({
      id,
      date,
      title,
      summary,
      source,
    })),
  });
  const text = await complete({ mode: "digest", input });
  let parsed;
  try {
    parsed = JSON.parse(
      text.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi, ""),
    );
  } catch {
    throw Error("未收到可用的精选，原信息流已保留");
  }
  const result = validate(edition, { time: Date.now(), items: parsed?.items });
  const choices = new Set(rows.map((x) => x.id));
  if (result.items.some((x) => !choices.delete(x.id)))
    throw Error("模型给出了未提供或重复的条目，请重新精选");
  return result;
}
// Keep today's editorial order, but do not let an old edition bury new daily deliveries.
function present(events, edition) {
  events = events.filter(recommendable);
  const visible = new Map(events.map((x) => [x.id, x]));
  const latest = events.reduce(
    (day, x) => (x.date && x.date > day ? x.date : day),
    "",
  );
  const chosen = (edition?.items || [])
    .filter((x) => visible.has(x.id))
    .map((x) => ({ ...visible.get(x.id), ...x, aiPick: true }));
  const today = edition && new Date(edition.time).toLocaleDateString("sv-SE");
  const pins = [
    ...(today && today >= latest ? chosen : []),
    ...events.filter((x) => x.featured && (!x.date || x.date >= latest)),
  ];
  const ordered = [],
    seen = new Set();
  const include = (x) => {
    const key = x.url ? canonical(x.url) : x.id;
    if (seen.has(key)) return;
    seen.add(key);
    ordered.push(x);
  };
  for (const item of pins) {
    if (ordered.length === 12) break;
    include(item);
  }
  const count = ordered.length;
  // RSS requests finish in arbitrary order. Sort their slots by publication day.
  const rss = events
    .filter((x) => x.id.startsWith("feed-"))
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  let cursor = 0;
  for (const item of events)
    include(item.id.startsWith("feed-") ? rss[cursor++] : item);
  return { ordered, count };
}
module.exports = { digest, candidates, present };
