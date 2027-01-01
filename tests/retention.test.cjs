const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { openStore } = require("../desktop/core.cjs");
const seed = require("../desktop/seed.json");
const day = 86400000;
function fixture(t) {
  const db = openStore(":memory:", seed);
  t.after(() => db.close());
  return db;
}
test("opt-in expiry follows update time; protects bookmarks, notes, words, conversation, timelines and original snapshots", (t) => {
  const db = fixture(t);
  const input = structuredClone(seed.items[0]);
  const ids = [
    "unread",
    "saved",
    "collected",
    "note",
    "word",
    "chat",
    "point",
    "source",
    "feed-test",
    "feed-more",
  ];
  const items = ids.map((id) => ({ ...input, id }));
  db.put({ version: 1, items });
  const snapshot = db.snapshot();
  assert.equal(db.prune(Date.now() + 400 * day), 0);
  db.put({
    version: 1,
    items: [
      {
        id: "line",
        kind: "timeline",
        title: "历史",
        summary: "日期精度",
        body: "时间线",
        topics: ["测试"],
        blocks: [
          {
            title: "样例",
            type: "timeline",
            points: [
              {
                label: "A",
                when: "约公元前 3 世纪",
                end: "公元 2 世纪",
                target: "point",
              },
            ],
          },
        ],
      },
    ],
  });
  db.save({
    ...snapshot.library,
    history: ids,
    saved: ["saved"],
    kept: ["collected"],
    words: [
      { id: "w", time: 1, word: "interest", quote: "interest", ref: "word" },
    ],
    notes: [{ id: "n", time: 1, text: "keep", ref: "note" }],
    inbox: [{ id: "i", input: "text", done: "source", time: 1 }],
    chats: [
      {
        id: "c",
        time: 1,
        title: "对话",
        messages: [
          {
            role: "user",
            content: "text",
            sources: [{ id: "chat", label: "chat" }],
          },
        ],
      },
    ],
    prefs: { rss: 14, retention: 30 },
  });
  assert.equal(db.prune(Date.now() + 13 * day), 0);
  assert.equal(db.prune(Date.now() + 15 * day), 2);
  assert.equal(db.prune(Date.now() + 31 * day), 1);
  assert.equal(db.prune(Date.now() + 60 * day), 0);
  assert.deepEqual(db.get("library").history, ids.slice(1, 8));
  db.checkBackup({ format: "iwonder-1", ...db.snapshot() });
});
test("private original collection is isolated from public read and subsequent update-only grant", (t) => {
  const db = fixture(t),
    x = { ...seed.items[0], id: "internal", original: "only for self" };
  db.put({ version: 1, items: [x] }, "private");
  assert(!db.publicRows().some((v) => v.id === x.id));
  assert.throws(() => db.put({ version: 1, items: [x] }, "agent"));
  db.put({ version: 1, items: [{ ...x, id: "agent-own" }] }, "agent", false);
  assert.throws(() =>
    db.put(
      { version: 1, items: [{ ...x, id: "agent-own", body: "new" }] },
      "agent",
      false,
    ),
  );
  assert.equal(db.rows().find((x) => x.id === "agent-own").body, x.body);
});
test("stable links and multilingual aliases resolve to one concept", () => {
  const { matchTerms } = require("../desktop/collect.cjs");
  assert.deepEqual(matchTerms("Inflation 与通胀、通货膨胀", seed.items), [
    "inflation",
  ]);
  const d = [
    { id: "a", kind: "concept", aliases: ["同名"], title: "名称一" },
    { id: "b", kind: "concept", aliases: ["同名"], title: "名称二" },
  ];
  assert.deepEqual(matchTerms("同名", d), []);
});

test("restoring preserves private Vault, transitive references, local chat and selected public seed only", async (t) => {
  const db = fixture(t);
  const entry = {
    ...seed.items[0],
    id: "vault-a",
    body: "vault private",
    source: "Obsidian",
    topics: ["private topic"],
  };
  db.syncItems([entry]);
  const fork = {
    ...seed.items[0],
    id: "linked-copy",
    refs: ["vault-a"],
    body: "derived local text",
  };
  db.put({ version: 1, items: [fork] });
  const chat = {
    id: "conversation",
    title: "discussion",
    time: 1,
    messages: [
      {
        role: "user",
        content: "explain",
        sources: [{ id: "my-note", label: "note" }],
      },
      { role: "assistant", content: "private answer" },
    ],
  };
  db.save({
    ...db.get("library"),
    notes: [{ id: "my-note", text: "personal", ref: "linked-copy", time: 1 }],
    chats: [chat],
    interests: ["private topic", "物理学"],
  });
  const batch = await require("../desktop/collect.cjs").collect(
    { type: "chat", id: chat.id, useAI: false },
    db.snapshot(),
  );
  assert(batch[0].localOnly);
  db.put({ version: 1, items: batch }, "private");
  assert(!db.publicRows().some((x) => x.id === "linked-copy"));
  db.restore({ format: "iwonder-1", ...db.snapshot() });
  assert.equal(db.owner("vault-a"), "vault");
  assert.equal(db.publicRows().length, seed.items.length);
  const { project, materialize } = require("../desktop/replica.cjs");
  const s = db.syncSnapshot(),
    projection = project(s);
  assert.deepEqual(projection.library.interests, ["物理学"]);
  assert.equal(projection.items.length, seed.items.length);
  assert(!JSON.stringify(projection).includes("private answer"));
  assert(!projection.library.chats.length && !projection.library.notes.length);
  assert.equal(materialize(s, projection).items.length, s.items.length);
});
test("expired RSS entries leave no stale position and stay out of automatic refresh", (t) => {
  const db = fixture(t);
  const x = { ...seed.items[0], id: "feed-sample" };
  db.put({ version: 1, items: [x] }, "rss");
  db.save({
    ...db.get("library"),
    hidden: [x.id],
    positions: { [x.id]: 130 },
    prefs: { rss: 7 },
  });
  db.prune(Date.now() + 10 * day);
  const l = db.get("library");
  assert.deepEqual(l.positions, {});
  assert.deepEqual(l.hidden, []);
  assert.deepEqual(l.expiredFeeds, [x.id]);
});

test("HTTPS subscriptions are actually durable, never accept embedded credentials or insecure URLs", (t) => {
  const db = fixture(t);
  const lib = db.get("library");
  const subscribe = (url) =>
    db.save({ ...lib, feeds: [{ url, topic: "科技" }] });
  subscribe("https://www.solidot.org/index.rss");
  assert.equal(
    db.get("library").feeds[0].url,
    "https://www.solidot.org/index.rss",
  );
  assert.throws(() => subscribe("http://example.org/rss"));
  assert.throws(() => subscribe("https://example:pass@example.org/rss"));
  assert.throws(() => subscribe("not a URL"));
});
