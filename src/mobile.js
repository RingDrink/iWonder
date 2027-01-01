import markdown from "../desktop/markdown.cjs";
import intake from "../desktop/intake.cjs";
import editions from "../desktop/digest.cjs";
import subjects from "../desktop/subject.cjs";
import { mount } from "./App";
import "./mobile.css";
import {
  native,
  appearance,
  pronounce,
  transport,
  download,
  external,
  pickFile,
} from "./device";
import seed from "../desktop/seed.json";
import protection from "../desktop/scope.cjs";
import schema from "../desktop/schema.cjs";
import provider from "../desktop/provider.cjs";
import feeds from "../desktop/feeds.cjs";
import replica from "../desktop/replica.cjs";
import collection from "../desktop/collect.cjs";
import progress from "../desktop/progress.cjs";
const { validate, library, item, initial, bundle, unique, references } = schema;
const hash = async (s) =>
  [
    ...new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)),
    ),
  ]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 24);
const today = () => new Date().toLocaleDateString("sv-SE");
function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("iwonder-reader", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("data");
    req.onerror = () => reject(Error("设备存储不可用"));
    req.onsuccess = () => resolve(req.result);
  });
}
const load = (db) =>
  new Promise((resolve, reject) => {
    const r = db.transaction("data").objectStore("data").get("current");
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
function save(db, data, key = "current") {
  return new Promise((resolve, reject) => {
    const tx = db.transaction("data", "readwrite");
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(Error("保存失败，请检查设备可用空间并备份"));
    tx.objectStore("data").put(data, key);
  });
}
function bridge(db, initialData) {
  const d = initialData || {
    items: seed.items.map((x) => validate(item, x)),
    library: structuredClone(initial),
    owners: Object.fromEntries(seed.items.map((x) => [x.id, "seed"])),
    queue: [],
    versions: [],
    times: {},
  };
  let notify = () => {},
    send = () => {},
    pending,
    controller,
    active = "",
    issue = "";
  const snapshot = () =>
    structuredClone({
      items: d.items,
      library: d.library,
      owners: d.owners,
      queue: d.queue,
    });
  const apply = (s) => {
    const previous = new Map(d.items.map((x) => [x.id, x]));
    const versions = [];
    const times = {};
    for (const x of s.items) {
      const before = previous.get(x.id);
      const changed = !before || JSON.stringify(before) !== JSON.stringify(x);
      if (changed && before) versions.push({ item: before, time: Date.now() });
      s.owners[x.id] = protection.syncedOwner(s.owners[x.id], d.owners[x.id]);
      if (s.owners[x.id] !== "seed")
        times[x.id] = changed ? Date.now() : d.times[x.id] || Date.now();
    }
    d.versions = [...versions, ...d.versions].slice(0, 100);
    d.times = times;
    Object.assign(d, s);
  };
  const cloud = replica.makeSync({
    config: () => d.cloud,
    setConfig: (v) => (d.cloud = v),
    base: () => d.base,
    setBase: (v) => (d.base = v),
    snapshot,
    apply,
  });
  const models = Object.create(null);
  const store = () => save(db, d);
  function plan(data, owner = "user", allowUpdate = true) {
    const batch = validate(bundle, data),
      all = new Map(d.items.map((x) => [x.id, x]));
    uniqueIds(batch.items);
    const previous = [],
      items = [];
    for (const x of batch.items) {
      const prev = all.get(x.id);
      if (prev) {
        if (owner !== "user" && d.owners[x.id] !== owner)
          throw Error("没有更新此条目的权限");
        if (prev.kind !== x.kind) throw Error("已有内容的类型不可更改");
        if (JSON.stringify(x) === JSON.stringify(prev)) continue;
        if (
          x.id.startsWith("md-") &&
          x.source === "Markdown 导入" &&
          x.body === prev.body &&
          x.title === prev.title
        )
          continue;
        if (!allowUpdate) throw Error("该授权只能新增内容");
        previous.push(prev);
      }
      items.push(x);
      all.set(x.id, x);
    }
    unique([...all.values()]);
    return {
      items,
      previous,
      added: items.length - previous.length,
      updates: previous.length,
      skipped: batch.items.length - items.length,
    };
  }
  function uniqueIds(items) {
    if (new Set(items.map((x) => x.id)).size !== items.length)
      throw Error("内容 ID 重复");
  }
  function put(data, owner, allowUpdate) {
    const result = plan(data, owner, allowUpdate);
    const ids = new Set(result.items.map((x) => x.id));
    for (const x of result.items) {
      d.owners[x.id] = owner || "user";
      d.times[x.id] = Date.now();
    }
    d.versions = [
      ...result.previous.map((item) => ({ item, time: Date.now() })),
      ...d.versions,
    ].slice(0, 100);
    d.items = [...result.items, ...d.items.filter((x) => !ids.has(x.id))];
    return result;
  }
  function preview(data, options = {}) {
    const pendingId = crypto.randomUUID();
    if (data.format === "iwonder-progress-1") {
      const { stats } = progress.mergeProgress(data, d.items, d.library);
      pending = { pendingId, progress: data };
      return { ...stats, pendingId };
    }
    if (data.format === "iwonder-1") {
      if (!Array.isArray(data.items)) throw Error("备份结构无效");
      const items = data.items.map((x) => validate(item, x));
      if (!items.length) throw Error("备份为空");
      unique(items);
      const l = validate(library, data.library);
      const ids = new Set(items.map((x) => x.id));
      if (
        [
          ...l.saved,
          ...l.history,
          ...(l.kept || []),
          ...(l.words || []).map((w) => w.ref),
          ...l.inbox.map((t) => t.done),
          ...l.notes.map((n) => n.ref),
        ].some((x) => x && !ids.has(x))
      )
        throw Error("备份引用失效");
      pending = { pendingId, backup: { items, library: l } };
      return { backup: true, pendingId, count: items.length };
    }
    const result = plan(data, options.owner, options.allowUpdate);
    pending = { ...options, data, result, pendingId };
    return { ...result, pendingId };
  }
  function prune() {
    const expired = protection.expiredItems(d.items, d.library, d.times);
    if (expired.size) {
      d.items = d.items.filter((x) => !expired.has(x.id));
      d.library = protection.cleanedLibrary(d.library, expired);
      d.versions = d.versions.filter((v) => !expired.has(v.item.id));
      for (const id of expired) {
        delete d.times[id];
        delete d.owners[id];
      }
    }
    return expired.size;
  }
  async function feed(spec) {
    const url = feeds.feedUrl(spec.url);
    const r = await transport(url, {
      signal: AbortSignal.timeout(18000),
      redirect: "error",
    });
    if (!r.ok) throw Error("来源不可用 · " + r.status);
    const xml = await r.text();
    if (xml.length > 3000000) throw Error("订阅过大");
    const rows = feeds.parseFeed(xml, url, spec.topic, d.items, () => "-");
    return Promise.all(
      rows.map(async (x) => ({
        ...x,
        id: "feed-" + (await hash(feeds.canonical(x.url))),
      })),
    );
  }
  async function reload() {
    const errors = [];
    let count = 0;
    for (const f of d.library.feeds) {
      try {
        const rows = await feed(f);
        const items = rows.filter(
          (x) =>
            !d.library.expiredFeeds?.includes(x.id) &&
            !d.items.some((y) => y.id === x.id || y.url === x.url),
        );
        if (items.length) count += put({ version: 1, items }, "rss").added;
      } catch (e) {
        errors.push(
          f.topic +
            " · " +
            (e.message.includes("fetch")
              ? "来源禁止浏览器跨域，请使用原生客户端或桌面同步"
              : e.message),
        );
      }
    }
    const expired = prune();
    if (d.cloud?.auto)
      try {
        const r = await cloud.sync();
        issue = r.errors[0] || "";
        count += r.delivered;
        errors.push(...r.errors);
      } catch (e) {
        errors.push(e.message);
      }
    return { count, expired, errors };
  }
  async function run(arg) {
    if (controller) throw Error("已有请求在进行");
    controller = new AbortController();
    try {
      const id = d.library.prefs?.models?.[arg.mode];
      const c = models[id] || models[active];
      const complete = (spec) =>
        provider.request(
          c,
          null,
          provider.prompt(spec),
          controller.signal,
          !native && spec.mode === "ask" ? send : undefined,
          transport,
        );
      if (arg.mode === "digest")
        return await editions.digest(snapshot(), complete);
      if (arg.mode === "subject") {
        const before = snapshot();
        const data = await subjects.subject(arg, before, complete, c?.model);
        if (
          arg.prior &&
          JSON.stringify(before.items.find((x) => x.id === arg.prior)) !==
            JSON.stringify(d.items.find((x) => x.id === arg.prior))
        )
          throw Error("专题已变化，请重新打开");
        return preview(data, { owner: "private", keep: true });
      }
      if (arg.mode === "collect") {
        if (collection.isStructured(arg, d.items)) {
          d.library.kept = [...new Set([...(d.library.kept || []), arg.id])];
          return arg.id;
        }
        const batch = await collection.collect(
          arg,
          snapshot(),
          complete,
          c?.model,
        );
        put({ version: 1, items: batch }, "private");
        d.library.kept = [
          ...new Set([...(d.library.kept || []), ...batch.map((x) => x.id)]),
        ];
        return batch[0].id;
      }
      const answer = await complete(arg);
      if (["generate", "concept"].includes(arg.mode)) {
        const data = provider.generated(
          answer,
          c.model,
          d.items,
          today(),
          arg.mode === "concept" ? arg.input.trim() : null,
        );
        if (arg.mode === "generate" && arg.keep !== false)
          data.items[0].original = arg.input;
        return preview(data, { owner: "private", keep: true });
      }
      return answer;
    } finally {
      controller = null;
    }
  }
  function syncInfo() {
    const info = cloud.info();
    return info ? { ...info, issue: info.issue || issue } : null;
  }
  const actions = {
    speak: pronounce,
    appearance,
    state: () => ({
      ...snapshot(),
      queue: intake.reviewList(d.queue),
      native,
      models: provider.expose(models),
      active,
      agent: { grants: [] },
      files: [],
      versions: d.versions,
      cloud: syncInfo(),
    }),
    save: (fields) => {
      d.library = validate(library, { ...d.library, ...fields });
    },
    model: (arg) => {
      if (!Object.hasOwn(provider.presets, arg.id) || !arg.model?.trim())
        throw Error("请填写模型 ID");
      const url = new URL(
        arg.id === "custom" ? arg.base : provider.presets[arg.id].base,
      );
      if (
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        url.search ||
        url.hash
      )
        throw Error("手机端需使用不含参数的 HTTPS 服务地址");
      const base = url.href.replace(/\/+$/, "");
      const sessionKey =
        arg.key?.trim() ||
        (models[arg.id]?.base === base ? models[arg.id].sessionKey : "");
      if (!sessionKey) throw Error("请填写 API Key");
      models[arg.id] = { model: arg.model.trim(), base, sessionKey };
      active = arg.id;
    },
    listModels: (id) => provider.list(models[id], null, transport),
    chooseModel: ({ id, model }) => {
      if (models[id]) {
        models[id].model = model;
        active = id;
      }
    },
    remove: (id) => {
      delete models[id];
      if (active === id) active = Object.keys(models)[0] || "";
    },
    activate: (id) => {
      if (models[id]) active = id;
    },
    cancel: () => controller?.abort(),
    run,
    feed,
    reload,
    external,
    select: (items) => preview({ version: 1, items }, { owner: "rss" }),
    review: (id) => {
      const row = d.queue.find((q) => q.id === id);
      if (!row) throw Error("供稿已经处理，请刷新收件箱");
      return preview(row.data, {
        owner: row.owner,
        allowUpdate: row.allowUpdate,
        queue: id,
      });
    },
    discard: (id) => {
      d.queue = d.queue.filter((x) => x.id !== id);
    },
    revert: ({ id, time }) => {
      const x = d.versions.find((v) => v.item.id === id && v.time === time);
      return preview({ version: 1, items: [x.item] }, { owner: d.owners[id] });
    },
    readFile: async () => {
      const f = await pickFile();
      if (!f) return null;
      if (f.size > 128 * 1024 * 1024) throw Error("文件过大");
      const raw = (await f.text()).replace(/^\uFEFF/, "");
      if (/\.md$/i.test(f.name)) {
        const item = markdown.parseMarkdown(raw, f.name.slice(0, -3), today());
        const id = "md-" + (await hash(markdown.markdownKey(item)));
        return preview(
          { version: 1, items: [{ ...item, id }] },
          { owner: "private" },
        );
      }
      return preview(JSON.parse(raw));
    },
    import: async (id) => {
      if (!pending || pending.pendingId !== id) throw Error("请重新预览");
      const a = pending;
      if (a.progress)
        d.library = progress.mergeProgress(a.progress, d.items, d.library).next;
      else if (a.backup) {
        if (cloud.isSyncing()) throw Error("正在同步，请在同步结束后恢复备份");
        await save(db, { library: d.library, items: d.items }, "beforeRestore");
        if (cloud.isSyncing()) throw Error("正在同步，请在同步结束后恢复备份");
        Object.assign(d, a.backup, {
          owners: protection.restoredOwners(
            a.backup.items,
            seed.items.map((x) => validate(item, x)),
          ),
          versions: [],
          times: Object.fromEntries(
            a.backup.items
              .filter((i) => !seed.items.some((s) => s.id === i.id))
              .map((i) => [i.id, Date.now()]),
          ),
          queue: [],
          cloud: null,
          base: null,
        });
      } else {
        if (
          JSON.stringify(a.result) !==
          JSON.stringify(plan(a.data, a.owner, a.allowUpdate))
        )
          throw Error("内容已变化，请重新预览");
        const result = put(a.data, a.owner, a.allowUpdate);
        if (a.keep)
          d.library.kept = [
            ...new Set([
              ...(d.library.kept || []),
              ...result.items.map((x) => x.id),
            ]),
          ];
        if (a.queue) actions.discard(a.queue);
      }
      pending = null;
    },
    backup: () =>
      download(
        "iWonder-" + today() + ".json",
        JSON.stringify(
          { format: "iwonder-1", items: d.items, library: d.library },
          null,
          2,
        ),
      ),
    export: () =>
      download(
        "iWonder-notes.md",
        d.library.notes
          .map(
            (n) =>
              "## " +
              (d.items.find((x) => x.id === n.ref)?.title ||
                n.topic ||
                "随手记") +
              "\n\n" +
              (n.quote ? "> " + n.quote + "\n\n" : "") +
              n.text,
          )
          .join("\n\n---\n\n"),
      ),
    pair: cloud.provision,
    sync: cloud.sync,
    unpair: cloud.disconnect,
    autoSync: cloud.toggle,
    remoteGrant: cloud.grant,
    remoteStatus: cloud.status,
    remoteRevoke: cloud.revoke,
  };
  async function call(name, arg) {
    if (!Object.hasOwn(actions, name)) throw Error("手机暂不支持此操作");
    let r;
    try {
      r = await actions[name](arg);
      if (name === "sync") issue = r.errors[0] || "";
      if (name === "unpair" || name === "pair") issue = "";
    } catch (e) {
      if (name === "sync" && !e.message.includes("正在同步")) {
        issue = e.message;
        if (d.cloud?.needsPairing) await store();
      }
      throw e;
    }
    if (
      [
        "save",
        "import",
        "run",
        "pair",
        "sync",
        "unpair",
        "autoSync",
        "remoteStatus",
        "remoteRevoke",
        "reload",
        "discard",
      ].includes(name)
    )
      await store();
    return r;
  }
  async function background() {
    if (!d.cloud?.auto) return;
    try {
      const result = await call("sync");
      if (result.conflicts) notify("同步发生冲突，已保留编辑内容");
      else if (result.changed || issue) notify(issue || "空间已同步");
    } catch (e) {
      if (e.status === 401) notify("设备授权已失效，请在同步设置中重新配对");
    }
  }
  window.iWonderShare = async (value) => {
    const input = String(value).trim().slice(0, 40000);
    if (!input) return;
    await call("save", {
      inbox: [
        { id: crypto.randomUUID(), input, time: Date.now() },
        ...d.library.inbox,
      ],
    });
    notify("已存入收件箱");
  };
  return {
    call,
    systemDark: () => window.IWAndroid?.systemDark?.(),
    delta: (f) => {
      send = f;
      return () => {
        send = () => {};
      };
    },
    listen: (f) => {
      notify = f;
      if (prune()) store();
      const timer = setInterval(background, 120000);
      if (d.library.prefs?.autoFeeds)
        call("reload")
          .then((r) => notify(r.errors[0] || "订阅已刷新"))
          .catch((e) => notify(e.message));
      else background();
      const shared = new URLSearchParams(location.search);
      if (shared.has("share") || shared.has("url")) {
        window.iWonderShare(
          [shared.get("title"), shared.get("share"), shared.get("url")]
            .filter(Boolean)
            .join("\n"),
        );
        history.replaceState(null, "", location.pathname);
      }
      if (window.IWAndroid) window.IWAndroid.ready();
      if (window.webkit?.messageHandlers?.iw)
        window.webkit.messageHandlers.iw.postMessage({ method: "ready" });
      return () => {
        clearInterval(timer);
        notify = () => {};
      };
    },
  };
}
open()
  .then(async (db) => {
    const data = await load(db);
    const theme = data?.library?.theme || "auto";
    const dark =
      theme === "night" ||
      (theme === "auto" &&
        (window.IWAndroid?.systemDark?.() ??
          matchMedia("(prefers-color-scheme: dark)").matches));
    document.documentElement.style.colorScheme = dark ? "dark" : "light";
    mount(bridge(db, data));
    if (!native && "serviceWorker" in navigator)
      navigator.serviceWorker.register("./sw.js").catch(() => {});
  })
  .catch(
    (e) =>
      (document.getElementById("root").textContent =
        "无法打开本机书架 · " + e.message),
  );
