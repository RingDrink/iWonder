const { contains } = require("./terms.cjs");
const { scope } = require("./scope.cjs");
const ai = require("./provider.cjs");
function matchTerms(body, existing) {
  const names = new Map();
  for (const x of existing)
    if (x.kind === "concept")
      for (const name of [x.title, x.english, ...(x.aliases || [])].filter(
        (t) => t?.length > 1,
      )) {
        const term = name.toLowerCase();
        names.set(
          term,
          names.has(term) && names.get(term) !== x.id ? null : x.id,
        );
      }
  const text = body.toLowerCase();
  return [
    ...new Set(
      [...names]
        .filter(([term, id]) => id && contains(text, term))
        .map(([, id]) => id),
    ),
  ].slice(0, 50);
}
async function collect(
  { type, id, keep = true, useAI = true },
  snapshot,
  complete,
  model,
) {
  const { items, library } = snapshot;
  const date = new Date().toLocaleDateString("sv-SE");
  let source, raw, title, topic, ref, url, body, summary;
  if (type === "chat") {
    const chat = library.chats?.find((c) => c.id === id);
    if (!chat) throw Error("请先完成一次对话");
    source = "对话记录";
    title = chat.title;
    topic = "对话";
    raw = chat.messages
      .map(
        (m) =>
          (m.role === "user" ? "我" : "AI") +
          " · " +
          (m.refs || []).map((r) => "@" + r).join(" ") +
          "\n" +
          m.content,
      )
      .join("\n\n");
    body = chat.messages
      .filter((m) => m.role === "assistant")
      .map((m) => m.content.slice(0, 350))
      .join("\n\n")
      .slice(0, 1600);
  } else if (type === "note") {
    const note = library.notes.find((n) => n.id === id);
    if (!note?.text.trim()) throw Error("请先写下内容");
    source = "我的笔记";
    raw = body = note.text;
    title =
      body
        .trim()
        .split("\n")[0]
        .replace(/^#+\s*/, "")
        .slice(0, 72) || "随手记";
    ref = note.ref;
    topic = note.topic || items.find((i) => i.id === ref)?.topics[0] || "笔记";
    useAI = false;
  } else {
    const x = items.find((i) => i.id === id);
    if (!x) throw Error("未找到文章");
    title = x.title;
    raw = x.original || x.body;
    summary = x.summary;
    topic = x.topics[0];
    source = x.source || "阅读摘录";
    url = x.url;
    body = x.original ? x.body : x.summary;
  }
  if (!raw || raw.length > 500000)
    throw Error("材料为空或超过五十万字，请分段收录");
  if (type === "note" && body.length > 60000)
    throw Error("单篇文章最多六万字，请分篇收录");
  let entry,
    extra = [];
  if (useAI) {
    if (raw.length > 60000) throw Error("整理材料超过六万字，请分段处理");
    const answer = await complete({
      mode: "collect",
      input: title + "\n\n" + raw,
      rules: library.prefs?.rules,
    });
    const bundle = ai.generated(answer, model, items, date);
    [entry, ...extra] = bundle.items;
    // Some models expand brief answers into a lecture despite the summary budget.
    if (
      raw.length < 300 &&
      entry.body.length > Math.min(80, raw.length) &&
      typeof entry.summary === "string" &&
      entry.summary.length < entry.body.length
    )
      entry.body = entry.summary;
    entry.links = [
      ...new Set([...entry.links, ...matchTerms(entry.body, items)]),
    ].slice(0, 50);
    entry.source = ("AI · " + source).slice(0, 120);
  } else {
    entry = {
      id: crypto.randomUUID(),
      title,
      summary: summary || body.slice(0, 160).trim() || title,
      source,
      topics: [topic],
      body: body || title,
      links: matchTerms(body || title, items),
      date,
    };
  }
  Object.assign(entry, {
    kind: "article",
    url,
    origin: id,
    refs: ref ? [ref] : [],
    original: keep && type !== "note" ? raw : undefined,
  });
  const batch = [entry, ...extra];
  if (scope(snapshot).skip.has(id)) for (const x of batch) x.localOnly = true;
  return batch;
}
function isStructured(arg, items) {
  return (
    ["topic", "timeline", "concept"].includes(arg.type) &&
    items.some((x) => x.id === arg.id && x.kind === arg.type)
  );
}
module.exports = { collect, matchTerms, isStructured };
