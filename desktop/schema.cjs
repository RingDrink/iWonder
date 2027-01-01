const { z } = require("zod");
const short = z.string().trim().min(1).max(120);
const id = z
  .string()
  .regex(/^[a-zA-Z0-9_-]{1,80}$/)
  .refine((x) => !Object.hasOwn(Object.prototype, x));
const day = z.iso.date();
const point = z
  .object({
    when: short,
    end: short.optional(),
    label: short,
    target: id.optional(),
    topic: short.optional(),
    detail: z.string().max(1200).optional(),
  })
  .strict();
const block = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("timeline"),
      title: short,
      points: z.array(point).min(1).max(2000),
    })
    .strict(),
  z
    .object({
      type: z.enum(["outline", "collection", "reference"]),
      title: short,
      ids: z.array(id).max(500),
    })
    .strict(),
  z
    .object({
      type: z.literal("table"),
      title: short,
      rows: z.array(z.array(z.string().max(400)).max(20)).max(300),
    })
    .strict(),
]);
const base = z
  .object({
    id,
    title: short,
    topics: z.array(short).min(1).max(10),
    summary: z.string().trim().min(1).max(600),
    body: z
      .string()
      .min(1)
      .max(60000)
      .refine((v) => !!v.trim()),
    aliases: z.array(short).max(100).optional(),
    localOnly: z.boolean().optional(),
    origin: id.optional(),
    original: z.string().max(500000).optional(),
    translation: z.string().max(120000).optional(),
    refs: z.array(id).max(100).optional(),
    blocks: z.array(block).max(60).optional(),
    image: z
      .string()
      .max(160000)
      .regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/)
      .optional(),
    imageCredit: short.optional(),
    featured: z.boolean().optional(),
    update: z.string().max(800).optional(),
    links: z.array(id).max(50).default([]),
    source: short.optional(),
    url: z
      .url({ protocol: /^https?$/ })
      .max(2048)
      .optional(),
  })
  .strict();
const item = z.discriminatedUnion("kind", [
  base.extend({
    kind: z.literal("event"),
    date: day,
    occurred: day.optional(),
    source: short,
    contexts: z.record(id, z.string().max(360)).optional(),
  }),
  base.extend({
    kind: z.enum(["article", "source", "topic", "timeline"]),
    date: day.optional(),
  }),
  base.extend({ kind: z.literal("concept"), english: short.optional() }),
]);
const bundle = z
  .object({ version: z.literal(1), items: z.array(item).min(1).max(500) })
  .strict();
const note = z
  .object({
    id,
    localOnly: z.boolean().optional(),
    ref: id.optional(),
    topic: short.optional(),
    quote: z.string().max(10000).optional(),
    text: z.string().max(100000),
    time: z.number().int().nonnegative(),
  })
  .strict();
const task = z
  .object({
    id,
    input: z.string().trim().min(1).max(40000),
    time: z.number().int(),
    done: id.optional(),
  })
  .strict();
const edition = z
  .object({
    time: z.number().int(),
    items: z
      .array(
        z
          .object({
            id,
            title: short,
            summary: z.string().trim().min(1).max(600),
          })
          .strict(),
      )
      .min(1)
      .max(12),
  })
  .strict();
const library = z
  .object({
    edition: edition.nullable().optional(),
    translations: z
      .record(
        id,
        z.object({ key: z.string().max(70), text: z.string().max(120000) }),
      )
      .optional(),
    expiredFeeds: z.array(id).max(25000).optional(),
    chats: z
      .array(
        z.object({
          id,
          localOnly: z.boolean().optional(),
          title: short,
          time: z.number(),
          messages: z.array(
            z.object({
              role: z.enum(["user", "assistant"]),
              content: z.string(),
              refs: z.array(short).optional(),
              sources: z
                .array(
                  z.object({
                    id: z.string().min(1).max(135),
                    label: short,
                    quote: z.string().max(10000).optional(),
                  }),
                )
                .optional(),
            }),
          ),
        }),
      )
      .optional(),
    words: z
      .array(
        z.object({
          id,
          word: short,
          quote: z.string().max(10000),
          ref: id.optional(),
          time: z.number(),
        }),
      )
      .optional(),
    kept: z.array(id).optional(),
    hidden: z.array(id).optional(),
    muted: z.array(short).optional(),
    prefs: z
      .object({
        autoFeeds: z.boolean().optional(),
        keep: z.boolean().optional(),
        rules: z.string().max(3000).optional(),
        retention: z.number().min(0).max(3650).optional(),
        rss: z.number().min(0).max(3650).optional(),
        keepByType: z.record(short, z.boolean()).optional(),
        daily: z.string().max(3000).optional(),
        models: z.record(short, short).optional(),
      })
      .strict()
      .optional(),
    positions: z.record(id, z.number().min(0)).optional(),
    saved: z.array(id),
    history: z.array(id),
    notes: z.array(note),
    inbox: z.array(task),
    theme: z.enum(["day", "night", "auto"]),
    size: z.number().int().min(16).max(24),
    marks: z.boolean(),
    interests: z.array(short).default([]),
    feeds: z
      .array(
        z
          .object({
            url: z
              .url({ protocol: /^https$/ })
              .max(2048)
              .refine((raw) => {
                try {
                  const u = new URL(raw);
                  return !u.username && !u.password;
                } catch {
                  return false;
                }
              }),
            topic: short,
          })
          .strict(),
      )
      .max(50)
      .default([]),
  })
  .strict();
const initial = {
  saved: [],
  history: [],
  notes: [],
  inbox: [],
  theme: "auto",
  size: 18,
  marks: true,
  interests: [],
  feeds: [],
};
function unique(items) {
  const ids = new Set(),
    terms = new Set();
  for (const x of items) {
    if (ids.has(x.id)) throw Error("内容 ID 重复：" + x.id);
    ids.add(x.id);
    if (x.kind === "concept") {
      if (terms.has(x.title))
        throw Error("同名概念已存在，请复用原 ID：" + x.title);
      terms.add(x.title);
    }
  }
  const byId = new Map(items.map((x) => [x.id, x]));
  for (const x of items) {
    for (const key of references(x))
      if (!byId.has(key)) throw Error("缺失关联条目：" + key);
  }
  for (const x of items)
    for (const k of [...x.links, ...Object.keys(x.contexts || {})])
      if (byId.get(k)?.kind !== "concept" || k === x.id)
        throw Error("无效的关联概念：" + k);
}
function references(x) {
  return [
    ...(x.refs || []),
    ...(x.blocks || []).flatMap(
      (b) => b.ids || b.points?.map((p) => p.target).filter(Boolean) || [],
    ),
  ];
}
function validate(schema, data) {
  const r = schema.safeParse(data);
  if (!r.success)
    throw Error(
      "格式错误：" +
        r.error.issues
          .slice(0, 3)
          .map((i) => i.path.join(".") + " " + i.code)
          .join("，"),
    );
  return r.data;
}
module.exports = {
  edition,
  item,
  bundle,
  library,
  note,
  id,
  short,
  initial,
  validate,
  unique,
  references,
};
