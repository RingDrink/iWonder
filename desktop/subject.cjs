const { validate, item, references, short } = require("./schema.cjs");
const { scope } = require("./scope.cjs");
async function subject(
  { title, ids, prior, instructions = "", useAI },
  snapshot,
  complete,
  model,
) {
  title = validate(short, title);
  if (
    !Array.isArray(ids) ||
    ids.length < 1 ||
    ids.length > 24 ||
    new Set(ids).size !== ids.length
  )
    throw Error("请选择 1 到 24 份不同的材料");
  const byId = new Map(snapshot.items.map((x) => [x.id, x]));
  const old = byId.get(prior);
  if (
    prior &&
    (!old ||
      old.kind !== "topic" ||
      !prior.startsWith("iw-topic-") ||
      old.title !== title)
  )
    throw Error("专题已变化，请重新打开");
  if (
    snapshot.items.some(
      (x) =>
        x.id !== prior &&
        ["topic", "timeline"].includes(x.kind) &&
        x.title === title,
    )
  )
    throw Error("已有同名专题，请更换标题或打开原专题补充");
  const rows = ids.map((id) => byId.get(id));
  if (!rows.every((x) => x && x !== old))
    throw Error("材料已发生变化，请重新选择");
  let result = {
    body: instructions.trim() || "按以下顺序阅读所选材料。",
    summary: instructions.trim().slice(0, 150) || title,
    blocks: [],
  };
  if (useAI) {
    const materials = rows.map((x) => ({
      id: x.id,
      title: x.title,
      date: x.occurred || x.date,
      source: x.source,
      summary: x.summary,
      body: x.body.slice(0, 2500),
    }));
    const output = await complete({
      mode: "subject",
      input: JSON.stringify({
        title,
        instructions: instructions.trim().slice(0, 2000),
        materials,
      }),
    });
    try {
      result = JSON.parse(
        output.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi, ""),
      );
    } catch {
      throw Error("专题格式不正确，请重试或选用手动整理");
    }
    if (
      !result?.body ||
      !result.summary ||
      !Array.isArray(result.blocks) ||
      result.blocks.length > 10
    )
      throw Error("专题内容不完整，请重试");
  }
  // Only material selected by the reader may become a reference or navigation target.
  const x = validate(item, {
    id: prior || "iw-topic-" + crypto.randomUUID(),
    kind: "topic",
    title,
    topics: [title],
    summary: result.summary,
    body: result.body,
    source: useAI ? ("AI · " + model).slice(0, 120) : "我的专题",
    date: new Date().toLocaleDateString("sv-SE"),
    blocks: [
      ...result.blocks.filter((b) => b?.type !== "reference"),
      { type: "reference", title: "参考材料", ids },
    ],
    links: rows.filter((i) => i.kind === "concept").map((i) => i.id),
  });
  if (
    references(x).some((k) => !ids.includes(k)) ||
    x.blocks.some((b) => b.points?.some((p) => p.topic))
  )
    throw Error("出现未选择的引用，已放弃本次结果，请重试");
  const { skip } = scope(snapshot);
  if (ids.some((k) => skip.has(k))) x.localOnly = true;
  return { version: 1, items: [x] };
}
module.exports = { subject };
