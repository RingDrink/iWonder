const { DatabaseSync } = require("node:sqlite");
const { z } = require("zod");
const { createHash } = require("node:crypto");
const {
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
} = require("./schema.cjs");
const {
  scope,
  restoredOwners,
  expiredItems,
  cleanedLibrary,
} = require("./scope.cjs");
const { mergeProgress } = require("./progress.cjs");
function openStore(path, seed) {
  const db = new DatabaseSync(path);
  db.exec(
    "PRAGMA busy_timeout=3000; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY,v TEXT NOT NULL); CREATE TABLE IF NOT EXISTS entry(id TEXT PRIMARY KEY, owner TEXT NOT NULL, data TEXT NOT NULL, seq INTEGER NOT NULL)",
  );
  const get = (k) =>
    JSON.parse(db.prepare("SELECT v FROM kv WHERE k=?").get(k)?.v ?? "null");
  const set = (k, v) =>
    db
      .prepare("INSERT OR REPLACE INTO kv VALUES(?,?)")
      .run(k, JSON.stringify(v));
  const rows = () =>
    db
      .prepare("SELECT data FROM entry ORDER BY seq DESC,rowid ASC")
      .all()
      .map((r) => JSON.parse(r.data));
  function tx(fn) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const r = fn();
      db.exec("COMMIT");
      return r;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  function insert(items, owner, seq) {
    const stmt = db.prepare(
      "INSERT INTO entry VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,seq=excluded.seq",
    );
    for (const x of items) stmt.run(x.id, owner, JSON.stringify(x), seq);
  }
  function plan(data, owner = "user") {
    const { items } = validate(bundle, data);
    if (new Set(items.map((x) => x.id)).size !== items.length)
      throw Error("同一内容包中 ID 重复");
    const current = rows();
    const old = new Map(current.map((x) => [x.id, x]));
    const changed = [];
    const previous = [];
    let updates = 0;
    for (const x of items) {
      const prev = old.get(x.id);
      if (prev) {
        if (
          owner !== "user" &&
          db.prepare("SELECT owner FROM entry WHERE id=?").get(x.id).owner !==
            owner
        )
          throw Error("该 ID 已被其他来源使用");
        if (prev.kind !== x.kind) throw Error("不能更改已有内容的类型");
        if (JSON.stringify(x) === JSON.stringify(prev)) continue;
        if (
          x.id.startsWith("md-") &&
          x.source === "Markdown 导入" &&
          x.body === prev.body &&
          x.title === prev.title
        )
          continue;
        previous.push(prev);
        updates++;
      }
      old.set(x.id, x);
      changed.push(x);
    }
    unique([...old.values()]);
    return {
      items: changed,
      previous,
      updates,
      added: changed.length - updates,
      skipped: items.length - changed.length,
    };
  }
  function prune(now = Date.now()) {
    const lib = get("library");
    const times = Object.fromEntries(
      db
        .prepare(
          "SELECT id,seq FROM entry WHERE seq>0 AND owner NOT IN ('seed','vault')",
        )
        .all()
        .map((v) => [v.id, v.seq]),
    );
    const expired = expiredItems(rows(), lib, times, now);
    if (expired.size)
      tx(() => {
        const remove = db.prepare("DELETE FROM entry WHERE id=?");
        for (const k of expired) remove.run(k);
        set("library", cleanedLibrary(lib, expired));
        set(
          "versions",
          (get("versions") || []).filter((v) => !expired.has(v.item.id)),
        );
      });
    return expired.size;
  }
  function put(data, owner = "user", allowUpdate = true) {
    return tx(() => {
      const { items, previous, ...result } = plan(data, owner);
      if (previous.length && !allowUpdate) throw Error("此授权只能新增内容");
      if (previous.length)
        set(
          "versions",
          [
            ...previous.map((item) => ({ item, time: Date.now() })),
            ...(get("versions") || []),
          ].slice(0, 100),
        );
      insert(items, owner, Date.now());
      if (owner === "user")
        for (const x of items)
          db.prepare(
            "UPDATE entry SET owner='user' WHERE id=? AND owner NOT IN ('vault','private')",
          ).run(x.id);
      return result;
    });
  }
  const fresh = !get("library");
  if (fresh)
    tx(() => {
      const items = validate(bundle, seed).items;
      unique(items);
      insert(items, "seed", 0);
      set("library", initial);
    });
  if (!fresh && !get("betaSeed")) {
    const existing = new Map(rows().map((y) => [y.id, y]));
    const patchAliases = db.prepare(
      "UPDATE entry SET data=? WHERE id=? AND owner='seed'",
    );
    tx(() => {
      for (const sample of seed.items) {
        const stored = existing.get(sample.id);
        if (
          stored &&
          stored.title === sample.title &&
          sample.aliases &&
          !stored.aliases
        )
          patchAliases.run(
            JSON.stringify(
              validate(item, { ...stored, aliases: sample.aliases }),
            ),
            stored.id,
          );
      }
    });
    const add = seed.items.filter(
      (x) => x.id.startsWith("iw-") && !existing.has(x.id),
    );
    if (add.length) {
      try {
        syncSeed(add);
      } catch {
        /* keep pre-existing library if sample IDs clash */
      }
    }
    db.prepare(
      "UPDATE entry SET owner='private' WHERE owner='user' AND id LIKE 'md-%'",
    ).run();
  }
  function syncSeed(add) {
    const items = validate(bundle, { version: 1, items: add }).items;
    unique([...rows(), ...items]);
    tx(() => insert(items, "seed", 0));
  }
  set("betaSeed", true);
  const snapshot = () => ({ items: rows(), library: get("library") });
  function checkBackup(data) {
    const backup = validate(
      z
        .object({
          format: z.literal("iwonder-1"),
          items: z.array(item).min(1),
          library,
        })
        .strict(),
      data,
    );
    unique(backup.items);
    const refs = new Set(backup.items.map((x) => x.id));
    const l = backup.library;
    if (
      [
        ...l.saved,
        ...l.history,
        ...(l.kept || []),
        ...(l.words || []).map((w) => w.ref),
        ...l.notes.map((x) => x.ref),
        ...l.inbox.map((x) => x.done),
      ].some((k) => k && !refs.has(k))
    )
      throw Error("备份含有失效引用");
    for (const list of [l.notes, l.inbox, l.words || [], l.chats || []])
      if (new Set(list.map((x) => x.id)).size !== list.length)
        throw Error("备份含有重复条目");
    return backup;
  }
  function restore(data) {
    const backup = checkBackup(data);
    tx(() => {
      db.exec("DELETE FROM entry");
      const owners = restoredOwners(backup.items, validate(bundle, seed).items);
      for (const name of ["seed", "vault", "private"])
        insert(
          backup.items.filter((i) => owners[i.id] === name),
          name,
          name === "seed" ? 0 : Date.now(),
        );
      set("library", backup.library);
      set("grants", []);
      set("folder", null);
      set("versions", []);
      set("vault", null);
      set("vaultHistory", {});
      set("queue", []);
      set("trustedFolder", false);
      set("fetchCovers", false);
      set("autoTerms", false);
      set("sync", null);
      set("cloud", null);
      set("syncBase", null);
      set("seenFolder", {});
    });
  }
  function syncSnapshot() {
    const owners = Object.fromEntries(
      db
        .prepare("SELECT id,owner FROM entry")
        .all()
        .map((x) => [x.id, x.owner]),
    );
    return { ...snapshot(), owners, queue: get("queue") || [] };
  }
  function applySync(snapshot) {
    const { items, owners, library: data, queue } = snapshot;
    const parsed = items.map((x) => validate(item, x));
    unique(parsed);
    tx(() => {
      const prev = new Map(rows().map((x) => [x.id, x]));
      const present = new Set(parsed.map((x) => x.id));
      const remove = db.prepare(
        "DELETE FROM entry WHERE id=? AND owner!='vault'",
      );
      for (const key of prev.keys()) if (!present.has(key)) remove.run(key);
      const versions = [],
        stamp = Date.now();
      for (const x of parsed) {
        const original = prev.get(x.id);
        if (original && JSON.stringify(original) === JSON.stringify(x))
          continue;
        if (original) versions.push({ item: original, time: Date.now() });
        const owner = owners[x.id];
        const accepted =
          owner === "seed" ||
          owner === "rss" ||
          /^remote-[a-f0-9]{32}$/.test(owner)
            ? owner
            : "private";
        insert([x], accepted, accepted === "seed" ? 0 : stamp);
      }
      if (versions.length)
        set(
          "versions",
          [...versions, ...(get("versions") || [])].slice(0, 100),
        );
      set("library", validate(library, data));
      set("queue", queue);
    });
  }
  return {
    syncSnapshot,
    applySync,
    get,
    set,
    rows,
    snapshot,
    prune,
    checkBackup,
    publicRows: () => {
      const snapshot = syncSnapshot(),
        { skip } = scope(snapshot, true);
      return snapshot.items.filter((x) => !skip.has(x.id));
    },
    owner: (id) =>
      db.prepare("SELECT owner FROM entry WHERE id=?").get(id)?.owner,
    syncItems: (items, owner = "vault") =>
      tx(() => {
        const all = new Map(rows().map((x) => [x.id, x]));
        for (const x of items) all.set(x.id, validate(item, x));
        unique([...all.values()]);
        insert(
          items.map((x) => all.get(x.id)),
          owner,
          Date.now(),
        );
        if (owner === "vault")
          for (const x of items)
            db.prepare(
              "UPDATE entry SET owner='vault' WHERE id=? AND owner!='private'",
            ).run(x.id);
      }),
    restore,
    plan,
    put,
    save: (l) => set("library", validate(library, l)),
    close: () => db.close(),
  };
}
function markdown(
  text,
  filename,
  date = new Date().toISOString().slice(0, 10),
) {
  const [head, ...rest] = text.trim().split(/\r?\n/);
  const body = head.startsWith("# ")
    ? rest.join("\n").trim() || head.slice(2).trim()
    : text.trim();
  const title = (
    head.startsWith("# ") ? head.slice(2).trim() || filename : filename
  ).slice(0, 120);
  return {
    version: 1,
    items: [
      {
        kind: "event",
        id:
          "md-" +
          createHash("sha256")
            .update(title + "\n" + body)
            .digest("hex")
            .slice(0, 24),
        date,
        title,
        body,
        summary: body.split("\n")[0].slice(0, 130),
        topics: ["随手读"],
        source: "Markdown 导入",
      },
    ],
  };
}
module.exports = {
  mergeProgress,
  unique,
  item,
  openStore,
  markdown,
  validate,
  bundle,
  initial,
};
