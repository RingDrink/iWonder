// Portable synchronization protocol. The relay receives ciphertext, daily preferences and raw submissions only.
const {
  library,
  validate,
  item,
  unique,
  bundle,
  references,
} = require("./schema.cjs");
const { encodeInvite, decodeInvite } = require("./pairing.cjs");
const { scope } = require("./scope.cjs");
const { daily } = require("./intake.cjs");
const encoder = new TextEncoder();
const hex = (bytes) =>
  Array.from(bytes, (v) => v.toString(16).padStart(2, "0")).join("");
const random = (n = 32) => crypto.getRandomValues(new Uint8Array(n));
const digest = async (value) =>
  hex(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", encoder.encode(value)),
    ),
  );
function base64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 24000)
    s += String.fromCharCode(...bytes.subarray(i, i + 24000));
  return btoa(s);
}
const binary = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
function endpoint(input) {
  let u;
  try {
    u = new URL(input);
  } catch {
    throw Error("请检查服务地址");
  }
  if (
    u.username ||
    u.password ||
    u.hash ||
    u.search ||
    !["", "/"].includes(u.pathname) ||
    !(
      u.protocol === "https:" ||
      (u.protocol === "http:" && u.hostname === "127.0.0.1")
    )
  )
    throw Error("服务地址需为 HTTPS 域名或本机测试地址");
  return u.origin;
}
async function request(c, route, body, token = c.token) {
  const url = endpoint(c.host) + "/v1/" + c.room + "/" + route;
  const r = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(35000),
    redirect: "error",
    credentials: "omit",
    cache: "no-store",
  }).catch(() => {
    throw Error("无法连接同步服务，请检查地址和网络。本地记录仍保留。");
  });
  const data = await r.json().catch(() => null);
  if (!r.ok || !data) {
    const err = Error((data?.error || "同步服务响应异常") + " · " + r.status);
    err.status = r.status;
    throw err;
  }
  return data;
}
const keyOf = (secret) =>
  crypto.subtle.importKey("raw", binary(secret), "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
async function transform(data, stream) {
  const reader = new Blob([data]).stream().pipeThrough(stream).getReader(),
    parts = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > 96 * 1024 * 1024) throw Error("资料超过同步上限");
    parts.push(value);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}
async function seal(c, value) {
  const iv = random(12);
  const bytes = encoder.encode(JSON.stringify(value));
  if (bytes.length > 96 * 1024 * 1024)
    throw Error("空间超过 96 MiB，请减少原文后再同步");
  const compressed = await transform(bytes, new CompressionStream("gzip"));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: encoder.encode(c.room) },
    await keyOf(c.secret),
    compressed,
  );
  const cipher = "iw1." + base64(iv) + "." + base64(new Uint8Array(encrypted));
  if (cipher.length > 15500000)
    throw Error("加密数据超过单次同步上限，保留本地版本");
  return cipher;
}
async function unseal(c, cipher) {
  if (!cipher) return null;
  try {
    const [format, nonce, data] = cipher.split(".");
    if (format !== "iw1") throw Error("version");
    const bytes = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: binary(nonce),
        additionalData: encoder.encode(c.room),
      },
      await keyOf(c.secret),
      binary(data),
    );
    return JSON.parse(
      new TextDecoder().decode(
        await transform(bytes, new DecompressionStream("gzip")),
      ),
    );
  } catch {
    throw Error("无法验证同步资料，已保留本地版本。请检查配对信息。");
  }
}
function same(x, y) {
  if (x === y) return true;
  if (
    !x ||
    !y ||
    typeof x !== "object" ||
    typeof y !== "object" ||
    Array.isArray(x) !== Array.isArray(y)
  )
    return false;
  if (Array.isArray(x))
    return x.length === y.length && x.every((a, i) => same(a, y[i]));
  const a = Object.keys(x),
    b = Object.keys(y);
  return (
    a.length === b.length &&
    a.every((k) => Object.hasOwn(y, k) && same(x[k], y[k]))
  );
}
function union(...sets) {
  return [...new Set(sets.flat())];
}
function reconcile(base, local, remote) {
  if (!remote) return { value: local, conflicts: 0 };
  let conflicts = 0;
  function mergeList(b = [], l = [], r = [], mode) {
    const maps = [b, l, r].map((a) => new Map(a.map((x) => [x.id, x])));
    const out = [];
    const locallyChanged =
      mode === "items"
        ? l
            .filter(
              (x) => !same(x, maps[0].get(x.id)) && !same(x, maps[2].get(x.id)),
            )
            .map((x) => x.id)
        : [];
    for (const id of union(
      locallyChanged,
      r.map((x) => x.id),
      l.map((x) => x.id),
    )) {
      const [before, left, right] = maps.map((m) => m.get(id));
      let chosen;
      if (same(left, right) || same(right, before)) chosen = left;
      else if (same(left, before)) chosen = right;
      else if (
        mode === "items" &&
        left &&
        right &&
        id.startsWith("md-") &&
        left.source === "Markdown 导入" &&
        same({ ...left, date: right.date }, right)
      ) {
        // Independently imported copies can differ only in the local import date.
        chosen = right;
      } else if (!left || !right) {
        // Only a concurrent edit can reach this branch for a previously synced record.
        if (before && ["notes", "chats", "words", "items"].includes(mode))
          conflicts++;
        chosen = left || right;
      } else {
        chosen = right;
        if (["notes", "chats", "items", "inbox"].includes(mode)) {
          conflicts++;
          const copy = { ...left, id: crypto.randomUUID() };
          if (mode === "chats")
            copy.title = ("本机副本 · " + copy.title).slice(0, 120);
          if (mode === "items") {
            copy.title =
              copy.title.slice(0, 91) + " · 本机副本 " + copy.id.slice(0, 8);
            if (copy.kind === "concept") copy.aliases = [];
          }
          out.push(copy);
        } else if (mode === "words")
          chosen = left.time > right.time ? left : right;
      }
      if (chosen) out.push(chosen);
    }
    if (mode !== "items") out.sort((x, y) => (y.time || 0) - (x.time || 0));
    return out;
  }
  const b = base?.library || {},
    l = local.library,
    r = remote.library;
  const lib = {};
  for (const key of ["chats", "notes", "words", "inbox"])
    lib[key] = mergeList(b[key], l[key], r[key], key);
  for (const key of [
    "saved",
    "kept",
    "interests",
    "history",
    "hidden",
    "muted",
  ]) {
    const was = new Set(b[key] || []),
      a = new Set(l[key] || []),
      c = new Set(r[key] || []);
    lib[key] = union(
      [...(same(b[key], l[key]) ? c : a)],
      [...c],
      [...a],
    ).filter((id) => !was.has(id) || (a.has(id) && c.has(id)));
  }
  lib.expiredFeeds = union(l.expiredFeeds || [], r.expiredFeeds || []).slice(
    0,
    25000,
  );
  lib.positions = { ...r.positions };
  for (const [key, value] of Object.entries(l.positions || {}))
    if (!same(value, b.positions?.[key])) lib.positions[key] = value;
  lib.prefs = {
    daily:
      (same(l.prefs?.daily || "", b.prefs?.daily || "")
        ? r.prefs?.daily
        : l.prefs?.daily) || "",
  };
  const value = {
    items: mergeList(base?.items, local.items, remote.items, "items"),
    owners: { ...local.owners, ...remote.owners },
    queue: mergeList(base?.queue, local.queue, remote.queue, "queue"),
    library: lib,
  };
  const titles = new Set();
  const existing = new Set(value.items.map((i) => i.id));
  const protectedIds = new Set([
    ...lib.saved,
    ...lib.kept,
    ...lib.chats.flatMap((c) =>
      c.messages.flatMap((m) => m.sources?.map((s) => s.id) || []),
    ),
    ...lib.notes.map((n) => n.ref),
    ...lib.words.map((w) => w.ref),
    ...lib.inbox.map((t) => t.done),
  ]);
  const sources = new Map(
    [...local.items, ...remote.items].map((x) => [x.id, x]),
  );
  function retain(id) {
    if (!id || existing.has(id) || !sources.has(id)) return;
    const x = sources.get(id);
    existing.add(id);
    value.items.push(x);
    for (const k of [...references(x), ...x.links]) retain(k);
  }
  for (const key of protectedIds) retain(key);
  for (const x of value.items)
    for (const k of [...references(x), ...x.links]) retain(k);
  for (const key of ["saved", "kept", "history"])
    lib[key] = lib[key].filter((id) => existing.has(id));
  for (const x of value.items)
    if (x.kind === "concept") {
      if (titles.has(x.title)) {
        const copy = { ...x };
        value.items[value.items.indexOf(x)] = copy;
        const old = x.title;
        let suffix = 1;
        do {
          copy.title = old.slice(0, 96) + " · 副本 " + suffix++;
        } while (titles.has(copy.title));
        titles.add(copy.title);
        conflicts++;
      }
      titles.add(x.title);
    }
  value.owners = Object.fromEntries(
    value.items.map((x) => [x.id, value.owners[x.id] || "private"]),
  );
  return { value, conflicts };
}
function project(snapshot) {
  const { items, library: l, owners = {}, queue = [] } = snapshot;
  const { skip, topics } = scope(snapshot);
  const selected = items.filter((i) => !skip.has(i.id));
  const lib = {
    prefs: { daily: l.prefs?.daily || "" },
    expiredFeeds: l.expiredFeeds || [],
  };
  for (const key of [
    "saved",
    "history",
    "kept",
    "hidden",
    "interests",
    "muted",
  ])
    lib[key] = (l[key] || []).filter((id) => !skip.has(id));
  for (const key of ["notes", "words", "inbox"])
    lib[key] = (l[key] || []).filter((n) => !skip.has(n.ref || n.done));
  lib.interests = lib.interests.filter((t) => !topics.has(t));
  lib.notes = lib.notes.filter((n) => !skip.has(n.id));
  lib.chats = (l.chats || []).filter((c) => !skip.has(c.id));
  lib.positions = Object.fromEntries(
    Object.entries(l.positions || {}).filter(([id]) => !skip.has(id)),
  );
  return {
    items: selected,
    library: lib,
    owners: Object.fromEntries(
      selected.map((i) => [
        i.id,
        owners[i.id]?.replace(/^synced:/, "") || "private",
      ]),
    ),
    queue: queue.filter((q) => q.owner.startsWith("remote-")),
  };
}
function materialize(snapshot, value) {
  const own = project(snapshot);
  const lib = {
    ...snapshot.library,
    ...value.library,
    prefs: {
      ...snapshot.library.prefs,
      daily: value.library.prefs?.daily || "",
    },
  };
  for (const key of [
    "saved",
    "history",
    "kept",
    "hidden",
    "interests",
    "muted",
    "notes",
    "words",
    "chats",
    "inbox",
  ]) {
    const available = new Set(own.library[key].map((x) => x.id || x));
    const missing = (snapshot.library[key] || []).filter(
      (x) => !available.has(x.id || x),
    );
    lib[key] = [...missing, ...(value.library[key] || [])];
  }
  lib.positions = {
    ...Object.fromEntries(
      Object.entries(snapshot.library.positions || {}).filter(
        ([id]) => !Object.hasOwn(own.library.positions, id),
      ),
    ),
    ...value.library.positions,
  };
  const known = new Set(own.items.map((x) => x.id));
  const items = [
    ...snapshot.items.filter((x) => !known.has(x.id)),
    ...value.items,
  ].map((i) => validate(item, i));
  unique(items);
  return {
    library: validate(library, lib),
    items,
    owners: { ...snapshot.owners, ...value.owners },
    queue: [
      ...(snapshot.queue || []).filter((q) => !q.owner.startsWith("remote-")),
      ...value.queue,
    ],
  };
}
function deliver(value, deliveries) {
  const index = new Map(value.items.map((x) => [x.id, x]));
  const ack = [],
    errors = [];
  for (const row of deliveries) {
    try {
      const data = validate(bundle, row.data);
      if (
        data.items.some(
          (i) =>
            i.localOnly || i.id.startsWith("vault-") || i.source === "Obsidian",
        )
      )
        throw Error("供稿不能使用资料库保留标记");
      if (!row.trusted) {
        if (!value.queue.some((x) => x.id === row.id))
          value.queue.push({
            id: row.id,
            data,
            owner: row.owner,
            name: row.name,
            time: row.time,
            allowUpdate: row.update,
          });
      } else {
        const trial = new Map(index);
        for (const x of data.items) {
          const prev = index.get(x.id);
          if (
            prev &&
            (value.owners[x.id] !== row.owner ||
              prev.kind !== x.kind ||
              (!row.update && !same(prev, x)))
          )
            throw Error("没有更新此内容的权限");
          trial.set(x.id, x);
        }
        unique([...trial.values()]);
        for (const x of data.items) {
          index.set(x.id, x);
          value.owners[x.id] = row.owner;
        }
        const ids = new Set(data.items.map((x) => x.id));
        value.items = [
          ...data.items,
          ...value.items.filter((x) => !ids.has(x.id)),
        ];
      }
      ack.push(row.id);
    } catch (e) {
      errors.push(row.name + " · " + e.message);
      if (!value.queue.some((x) => x.id === row.id))
        value.queue.push({ ...row, allowUpdate: row.update });
      ack.push(row.id);
    }
  }
  return { ack, errors };
}
function makeSync(adapter) {
  let running = false;
  function config() {
    const c = adapter.config();
    if (!c) throw Error("请先配对");
    return c;
  }
  function info() {
    const c = adapter.config();
    if (!c) return null;
    return {
      host: c.host,
      room: c.room,
      id: c.id,
      name: c.name,
      auto: c.auto,
      last: c.last,
      grants: c.grants || [],
      rev: c.rev,
      pending: c.pending,
      needsPairing: !!c.needsPairing,
      issue: c.needsPairing
        ? "这台设备的授权已失效，自动同步已暂停。本地内容仍保留。"
        : "",
    };
  }
  async function provision({ host, code, name, invite }) {
    if (adapter.config()) throw Error("请先断开已有空间");
    if (!name?.trim() || name.length > 60) throw Error("请填写设备名称");
    const c = {
      id: hex(random(16)),
      token: hex(random()),
      secret: base64(random()),
      room: hex(random(16)),
      name: name.trim(),
      auto: true,
    };
    if (invite) {
      let data;
      try {
        data = decodeInvite(invite);
      } catch {
        throw Error("配对码格式有误");
      }
      if (
        !/^[a-f0-9]{32}$/.test(data.room) ||
        !/^[a-f0-9]{64}$/.test(data.token) ||
        binary(data.secret).length !== 32
      )
        throw Error("配对码无效");
      c.host = endpoint(data.host);
      c.room = data.room;
      c.secret = data.secret;
      code = data.token;
    } else c.host = endpoint(host);
    await request(
      c,
      invite ? "join" : "create",
      { id: c.id, hash: await digest(c.token), name: c.name },
      code,
    );
    adapter.setBase(null);
    adapter.setConfig(c);
    return info();
  }
  async function grant({ name, type, trusted, update }) {
    const c = config(),
      token = hex(random()),
      id = hex(random(16));
    if (!name?.trim()) throw Error("请填写名称");
    await request(c, "grant", {
      name: name.trim(),
      id,
      type,
      hash: await digest(token),
      trusted,
      update,
    });
    if (type === "invite") return encodeInvite({ ...c, token });
    return { url: c.host + "/v1/" + c.room + "/items", token };
  }
  async function revoke(id) {
    const c = config();
    await request(c, "revoke", { id });
    return status();
  }
  async function status() {
    const c = config();
    const status = await request(c, "status");
    if (adapter.config()?.id === c.id) adapter.setConfig({ ...c, ...status });
    return info();
  }
  async function sync() {
    if (running) throw Error("正在同步");
    const c = config();
    running = true;
    try {
      for (let attempt = 0; attempt < 4; attempt++) {
        const data = await request(c, "sync");
        const remote = await unseal(c, data.cipher);
        const base = adapter.base(),
          snapshot = adapter.snapshot(),
          local = project(snapshot);
        const { value, conflicts } = reconcile(base, local, remote);
        const { ack, errors } = deliver(value, data.deliveries);
        materialize(snapshot, value);
        if (adapter.config()?.id !== c.id) throw Error("已断开连接");
        let rev = data.rev;
        const preferences = daily(value.library);
        const prefHash = await digest(JSON.stringify(preferences));
        if (
          !remote ||
          !same(remote, value) ||
          ack.length ||
          (prefHash !== c.prefHash && c.prefHash)
        ) {
          const cipher = await seal(c, value);
          if (adapter.config()?.id !== c.id) throw Error("已断开连接");
          try {
            const r = await request(c, "sync", {
              rev,
              cipher,
              ack,
              daily: preferences,
            });
            rev = r.rev;
          } catch (e) {
            if (e.status === 409 && attempt < 3) continue;
            throw e;
          }
        }
        const current = adapter.snapshot();
        if (adapter.config()?.id !== c.id) throw Error("已断开连接");
        const after = reconcile(local, project(current), value);
        const updated = materialize(current, after.value);
        const changed = !same(project(current), after.value);
        if (changed) adapter.apply(updated);
        adapter.setBase(value);
        adapter.setConfig({
          ...adapter.config(),
          rev,
          last: Date.now(),
          prefHash,
          grants: data.grants,
          pending: data.pending - ack.length,
          needsPairing: false,
        });
        return {
          rev,
          changed,
          conflicts: conflicts + after.conflicts,
          delivered: ack.length,
          errors,
        };
      }
    } catch (err) {
      // Only an explicit device authorization failure pauses background sync.
      // Timeouts and lost connectivity are safe to retry on their own.
      const current = adapter.config();
      if (err.status === 401 && current?.id === c.id) {
        adapter.setConfig({
          ...current,
          auto: false,
          needsPairing: true,
          grants: [],
          pending: 0,
        });
      }
      throw err;
    } finally {
      running = false;
    }
  }
  function disconnect() {
    if (running) throw Error("同步中，请稍后断开");
    adapter.setConfig(null);
    adapter.setBase(null);
  }
  function toggle(auto) {
    adapter.setConfig({ ...config(), auto: !!auto });
  }
  return {
    info,
    provision,
    sync,
    grant,
    revoke,
    status,
    disconnect,
    toggle,
    isSyncing: () => running,
  };
}
module.exports = {
  makeSync,
  project,
  materialize,
  reconcile,
  deliver,
  seal,
  unseal,
  request,
};
