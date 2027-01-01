const { test } = require("node:test");
const assert = require("node:assert/strict");
const { subject } = require("../desktop/subject.cjs");
const seed = require("../desktop/seed.json").items;
const rows = { items: seed };
test("manual topic retains the reading order without a model", async () => {
  const {
    items: [page],
  } = await subject(
    { title: "讨论", ids: ["bell", "gravity"], instructions: "我的想法" },
    rows,
  );
  assert.deepEqual(page.blocks[0].ids, ["bell", "gravity"]);
  assert.equal(page.body, "我的想法");
  assert.deepEqual(page.links, ["gravity"]);
});
test("topic builder rejects unselected destinations and HTML-kind blocks", async () => {
  const spec = { title: "专题", ids: ["bell"], useAI: true };
  for (const block of [
    { type: "collection", title: "其他", ids: ["m87"] },
    {
      type: "timeline",
      title: "wrong",
      points: [{ when: "y", label: "go", topic: "其他" }],
    },
    { type: "html", title: "bad", html: "<script>" },
  ]) {
    await assert.rejects(
      subject(
        spec,
        rows,
        async () =>
          JSON.stringify({ body: "one", summary: "two", blocks: [block] }),
        "model",
      ),
    );
  }
  await assert.rejects(subject({ ...spec, ids: ["bell", "bell"] }, rows));
});

test("AI shortlist excludes hidden and muted articles and rejects unlisted IDs", async () => {
  const { digest } = require("../desktop/digest.cjs");
  const sample = {
    ...seed[0],
    url: "https://example.org/news",
    source: "Sample",
    id: "feed-a",
  };
  const snapshot = {
    items: [
      sample,
      { ...sample, id: "feed-b", title: "hidden article" },
      { ...sample, id: "feed-c", title: "muted article", source: "Muted" },
    ],
    library: { hidden: ["feed-b"], muted: ["Muted"] },
  };
  const complete = async (spec) => {
    assert(
      !spec.input.includes("hidden article") &&
        !spec.input.includes("muted article"),
    );
    return JSON.stringify({
      items: [{ id: "feed-a", title: "中文标题", summary: "导读" }],
    });
  };
  const r = await digest(snapshot, complete);
  assert.equal(r.items[0].title, "中文标题");
  assert.equal(sample.title, seed[0].title);
  await assert.rejects(
    digest(snapshot, async () =>
      JSON.stringify({
        items: [{ id: "not-listed", title: "导读", summary: "导读" }],
      }),
    ),
  );
});

test("short conversations are condensed rather than expanded and retain reusable concepts", async () => {
  const { collect } = require("../desktop/collect.cjs");
  const { prompt } = require("../desktop/provider.cjs");
  const snapshot = {
    items: seed,
    library: {
      chats: [
        {
          id: "chat-short",
          title: "利率",
          messages: [
            { role: "user", content: "通胀对实际利率有何影响？" },
            {
              role: "assistant",
              content: "名义利率不变时，通胀上升会降低实际利率。",
            },
          ],
        },
      ],
    },
  };
  const [entry, ...other] = await collect(
    { type: "chat", id: "chat-short" },
    snapshot,
    async (spec) => {
      const system = prompt(spec)[0].content;
      assert.match(system, /二级摘要/);
      assert.doesNotMatch(system, /约 400 字/);
      assert.match(system, /短于原文/);
      return JSON.stringify({
        title: "通胀与实际利率",
        summary: "名义利率不变时，通胀上升会降低实际利率。",
        body: "额外扩写的材料。".repeat(40),
        concepts: [],
      });
    },
    "test",
  );
  assert.equal(entry.body, entry.summary);
  assert.ok(entry.body.length < entry.original.length);
  assert.ok(entry.original.includes("通胀对实际利率有何影响？"));
  assert.ok(entry.links.includes("real"));
  assert.equal(other.length, 0);
  assert.match(
    prompt({ mode: "generate", input: "示例" })[0].content,
    /约 400 字/,
  );
});

test("separate the first screen from the catalog and release old picks for next-day coverage", () => {
  const { present } = require("../desktop/digest.cjs");
  const yesterday = new Date(2027, 0, 1, 12).getTime();
  const old = {
    id: "feed-old",
    title: "yesterday",
    url: "https://example.org/news?utm_source=feed",
    date: "2027-01-01",
  };
  const recent = {
    id: "feed-today",
    title: "today",
    url: "https://example.org/now",
    date: "2027-01-02",
  };
  const mirror = {
    id: "agent-copy",
    title: "copy",
    url: "https://example.org/news#read",
    date: "2027-01-01",
    featured: true,
  };
  const edition = {
    time: yesterday,
    items: [{ id: old.id, title: "精选标题" }],
  };
  const first = present([mirror, old], edition);
  assert.equal(first.count, 1);
  assert.equal(first.ordered[0].title, "精选标题");
  assert.equal(first.ordered.length, 1);
  const next = present([old, recent, mirror], edition);
  assert.equal(next.count, 0);
  assert.deepEqual(next.ordered, [recent, old]);
  assert.equal(old.title, "yesterday");
  const many = Array.from({ length: 75 }, (_, i) => ({
    id: "item-" + i,
    featured: true,
  }));
  const scroll = present(many);
  assert.equal(scroll.count, 12);
  assert.equal(scroll.ordered.length, 75);
});

test("Codex connection requires an acknowledged ephemeral read-only session without inherited tools or instructions", () => {
  const { sessionOptions, isolated } = require("../desktop/chatgpt.cjs");
  const params = sessionOptions("temp", "reading-test");
  assert.deepEqual(params.dynamicTools, []);
  assert.deepEqual(params.environments, []);
  assert.equal(params.isolatedDynamicTools, true);
  assert(params.baseInstructions && params.developerInstructions);
  const ok = {
    isolatedDynamicTools: true,
    thread: { ephemeral: true },
    modelProvider: "openai",
    sandbox: { type: "readOnly" },
    instructionSources: [],
  };
  assert(isolated(ok));
  for (const change of [
    { isolatedDynamicTools: undefined },
    { thread: { ephemeral: false } },
    { sandbox: { type: "workspaceWrite" } },
    { modelProvider: "another" },
    { instructionSources: ["project"] },
  ]) {
    assert(!isolated({ ...ok, ...change }));
  }
});
