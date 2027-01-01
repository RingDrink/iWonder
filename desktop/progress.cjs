const { z } = require("zod");
const { note, id, validate, library } = require("./schema.cjs");
function mergeProgress(data, items, current) {
  const res = validate(
    z
      .object({
        format: z.literal("iwonder-progress-1"),
        notes: z.array(note),
        words: library.shape.words,
        positions: library.shape.positions,
        saved: z.array(id),
        history: z.array(id),
      })
      .strict(),
    data,
  );
  const known = new Set(items.map((x) => x.id));
  if (
    [
      ...res.saved,
      ...res.history,
      ...res.notes.map((n) => n.ref),
      ...(res.words || []).map((w) => w.ref),
    ].some((k) => k && !known.has(k))
  )
    throw Error("阅读包中的部分内容尚未收录到此书架");
  const ids = new Set(current.notes.map((n) => n.id));
  const added = [];
  for (const n of res.notes) {
    if (ids.has(n.id)) continue;
    ids.add(n.id);
    added.push(n);
  }
  const union = (a, b) => [...new Set([...a, ...b])];
  const next = {
    ...current,
    notes: [...added, ...current.notes],
    words: [
      ...(res.words || []).filter(
        (w) => !(current.words || []).some((x) => x.id === w.id),
      ),
      ...(current.words || []),
    ],
    positions: { ...res.positions, ...current.positions },
    saved: union(current.saved, res.saved),
    history: union(current.history, res.history),
  };
  return {
    next,
    stats: {
      progress: true,
      notes: added.length,
      words: next.words.length - (current.words?.length || 0),
      saved: next.saved.length - current.saved.length,
      history: next.history.length - current.history.length,
    },
  };
}
module.exports = { mergeProgress };
