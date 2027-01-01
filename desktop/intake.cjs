const { validate, bundle } = require("./schema.cjs");
const defaultRules =
  "聚焦当天值得理解的新进展。以一手资料为先，多源交叉核实，标出来源、原文网址、报道日期和不确定性。中文给出简报，英文材料保留可用的原文与段落对照。优先匹配已有概念和多语言别名。只标出有理解门槛、可跨报道复用的最小完整术语，保留能解释机制或制度的词，省去普通载体和临时修饰。复用稳定 ID。持续事件在 update 中写明新增情况，时间线由你编排，节点跳转到事件或子专题。挑选约 12 条 featured 精选，允许更多有价值的候选，不凑数。";
function daily(library) {
  return {
    version: 1,
    locale: "zh-CN",
    interests: library.interests,
    rules: library.prefs?.daily?.trim() || defaultRules,
    format:
      'Call iwonder_publish with {version:1,items:[...]}, or POST the same JSON to your configured items URL. Use a stable unique id (letters, digits, _, -). Supply title, summary, body, topics (1–10), source, links (concept IDs). Keep source, original URL and report date in source, url and date fields only. Omit repeated credits at the end of body. Optional image: original article JPEG as data:image/jpeg;base64,... (max 160000 characters), imageCredit: source attribution. Omit if unavailable. event requires date (YYYY-MM-DD), optional occurred, url, featured, update, original, translation. concept may include aliases and english. article/source/topic/timeline may also include refs and blocks. Blocks use {type:"timeline",title,points:[{when,label,end?,target?,topic?,detail?}]} or {type:"outline"|"collection"|"reference",title,ids} or {type:"table",title,rows:string[][]}. Only submit material you may share.',
  };
}
function ingest(store, grant, data) {
  const batch = validate(bundle, data);
  if (grant.trusted === true)
    return store.put(batch, grant.id, grant.update === true);
  const queue = store.get("queue") || [];
  if (queue.length >= 40) throw Error("收件箱中的待审内容过多，请先处理");
  const same = queue.find(
    (x) =>
      x.owner === grant.id && JSON.stringify(x.data) === JSON.stringify(batch),
  );
  if (!same)
    store.set("queue", [
      {
        id: crypto.randomUUID(),
        owner: grant.id,
        name: grant.name,
        time: Date.now(),
        allowUpdate: grant.update === true,
        data: batch,
      },
      ...queue,
    ]);
  return { queued: batch.items.length, duplicate: !!same };
}
function reviewList(queue = []) {
  return queue.map(({ id, name, time, data }) => ({
    id,
    name,
    time,
    count: data.items.length,
    title: data.items[0]?.title,
  }));
}
module.exports = { daily, ingest, defaultRules, reviewList };
