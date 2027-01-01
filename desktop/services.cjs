const { subject } = require("./subject.cjs");
const fs = require("node:fs"),
  path = require("node:path"),
  { createHash } = require("node:crypto");
const { chatgpt, selectedEffort } = require("./chatgpt.cjs"),
  ai = require("./provider.cjs"),
  { collect, isStructured } = require("./collect.cjs");
const { createVault } = require("./vault.cjs"),
  { fetchFeed } = require("./fetch-feed.cjs"),
  { markdown } = require("./core.cjs"),
  { daily, ingest, reviewList } = require("./intake.cjs");
function services({
  store,
  safeStorage,
  shell,
  dialog,
  win,
  refresh,
  notify,
  incoming,
  preview,
  configs,
  folder,
  today,
  recommend,
}) {
  const vault = createVault(store);
  let vaultTimer,
    controller,
    reloading = false,
    watcher,
    rescan,
    generation = 0;
  const sendDelta = (part) => {
    const w = win();
    if (w && !w.isDestroyed()) w.webContents.send("delta", part);
  };
  const codex = () => configs().codex;
  function expose() {
    const c = codex();
    const models = ai.expose(configs());
    if (c)
      models.unshift({
        id: "codex",
        configured: true,
        name: "ChatGPT · 订阅",
        model: c.model,
        choices: c.choices,
        efforts: c.efforts?.[c.model],
        effort: selectedEffort(c),
        needsCatalog: !c.efforts,
      });
    return {
      models,
      vault: vault.info(),
      platform: process.platform,
      versions: store.get("versions") || [],
      queue: reviewList(store.get("queue") || []),
      daily: daily(store.get("library")),
      trustedFolder: !!store.get("trustedFolder"),
    };
  }
  function flushVault() {
    clearTimeout(vaultTimer);
    try {
      return vault.writeAll();
    } catch (e) {
      notify("资料库写入暂停 · " + e.message);
      refresh("资料库写入暂停 · " + e.message);
    }
  }
  function save(fields) {
    const lib = { ...store.get("library"), ...fields };
    store.save(lib);
    if ((fields.notes || fields.kept) && store.get("vault")?.write) {
      clearTimeout(vaultTimer);
      vaultTimer = setTimeout(flushVault, 400);
    }
  }
  async function connect(model) {
    const { choices, efforts } = await chatgpt({
      mode: "login",
      open: (u) => shell.openExternal(u),
    });
    if (!choices.length) throw Error("没有可用模型");
    const selected = choices.includes(model)
      ? model
      : choices.includes(codex()?.model)
        ? codex().model
        : choices[0];
    store.set("models", {
      ...configs(),
      codex: { ...codex(), model: selected, choices, efforts },
    });
    store.set("active", "codex");
    return selected;
  }
  async function run(arg) {
    if (controller) throw Error("已有请求在进行");
    controller = new AbortController();
    if (termController) {
      for (const [id, owner] of interrupted || [])
        if (!pendingTerms.has(id)) pendingTerms.set(id, owner);
      termController.abort();
    }
    try {
      const l = store.get("library");
      const pick = l.prefs?.models?.[arg.mode];
      const id =
        pick && Object.hasOwn(configs(), pick) ? pick : store.get("active");
      const c = configs()[id];
      const complete = async (spec) => {
        const messages = ai.prompt(spec),
          signal = controller.signal,
          onDelta = spec.mode === "ask" ? sendDelta : undefined;
        if (id === "codex")
          return chatgpt({
            model: c.model,
            effort: selectedEffort(c),
            messages,
            signal,
            onDelta,
          });
        return ai.request(c, safeStorage, messages, signal, onDelta);
      };
      if (arg.mode === "digest") {
        // Consult local reading status without sending cached full text to AI.
        return await require("./digest.cjs").digest(
          store.snapshot(),
          complete,
          recommend,
        );
      }
      if (arg.mode === "subject") {
        const before = store.snapshot();
        const data = await subject(arg, before, complete, c?.model);
        if (
          arg.prior &&
          JSON.stringify(before.items.find((x) => x.id === arg.prior)) !==
            JSON.stringify(store.rows().find((x) => x.id === arg.prior))
        )
          throw Error("专题已变化，请重新打开");
        return preview(data, { owner: "private", keep: true });
      }
      if (arg.mode === "collect") {
        if (isStructured(arg, store.rows())) {
          save({
            kept: [...new Set([...(store.get("library").kept || []), arg.id])],
          });
          return arg.id;
        }
        const batch = await collect(arg, store.snapshot(), complete, c?.model);
        store.put({ version: 1, items: batch }, "private");
        const current = store.get("library");
        save({
          kept: [
            ...new Set([...(current.kept || []), ...batch.map((x) => x.id)]),
          ],
        });
        return batch[0].id;
      }
      if (arg.mode === "translate") {
        const paragraphs = arg.input.split(/\n+/).filter((p) => p.trim());
        const output = [];
        for (let i = 0; i < paragraphs.length;) {
          const start = i;
          let size = 0;
          while (
            i < paragraphs.length &&
            (i === start || size + paragraphs[i].length <= 5200)
          )
            size += paragraphs[i++].length;
          const text = await complete({
            ...arg,
            input: paragraphs.slice(start, i).join("\n\n"),
          });
          const translated = text
            .trim()
            .split(/\n+/)
            .filter((p) => p.trim());
          if (translated.length !== i - start)
            throw Error("译文和原文段落数量不一致，未保存错位的译文。请重试。");
          output.push(...translated);
        }
        return output.join("\n\n");
      }
      const answer = await complete(arg);
      if (["generate", "concept"].includes(arg.mode)) {
        const data = ai.generated(
          answer,
          c.model,
          store.rows(),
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
      void drainTerms();
    }
  }
  // Keep a finite sweep across ticks so new names cannot displace pending
  // submissions. Only the manual picker is limited to the first 100 names.
  let sweep;
  function autoFolder() {
    const root = folder();
    if (!root || !store.get("trustedFolder")) return 0;
    const hash = (x) => createHash("sha256").update(x).digest("hex");
    const prev = store.get("seenFolder") || {};
    if (!sweep || sweep.root !== root || !sweep.names.length) {
      const names = incoming(Infinity);
      // Inspect new names first, then revisit known files for edits.
      names.sort(
        (a, b) =>
          Number(Object.hasOwn(prev, a)) - Number(Object.hasOwn(prev, b)),
      );
      sweep = { root, names: names.reverse() };
    }
    let changed = 0,
      bytes = 0,
      dirty = false;
    for (
      let i = 0;
      i < 100 && sweep.names.length && bytes < 8 * 1024 * 1024;
      i++
    ) {
      const name = sweep.names.pop();
      try {
        const file = path.join(root, name),
          stat = fs.lstatSync(file);
        if (!stat.isFile() || stat.size > 2097152) continue;
        bytes += stat.size;
        const raw = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
        const digest = hash(raw);
        if (prev[name] === digest) continue;
        const isMarkdown = /\.md$/i.test(name);
        const data = isMarkdown
          ? markdown(raw, path.parse(file).name, today())
          : JSON.parse(raw);
        const result = ingest(
          store,
          {
            id: isMarkdown ? "private" : "folder-" + hash(root).slice(0, 32),
            trusted: true,
            update: !isMarkdown,
          },
          data,
        );
        prev[name] = digest;
        dirty = true;
        changed += result.added + result.updates;
      } catch (e) {
        notify("跳过 " + name + " · " + e.message.slice(0, 130));
      }
    }
    if (dirty) store.set("seenFolder", prev);
    return changed;
  }
  async function reload() {
    if (reloading) throw Error("正在刷新");
    reloading = true;
    try {
      const library = store.get("library"),
        list = [...library.feeds],
        errors = [];
      let count = autoFolder();
      async function worker() {
        while (list.length) {
          const f = list.shift();
          try {
            const rows = await fetchFeed(f, store.rows());
            const known = new Set([
              ...store.rows().flatMap((x) => [x.id, x.url].filter(Boolean)),
              ...(library.expiredFeeds || []),
            ]);
            const items = rows.filter(
              (x) => !known.has(x.id) && !known.has(x.url),
            );
            if (items.length)
              count += store.put({ version: 1, items }, "rss").added;
          } catch (e) {
            errors.push(f.topic + " · " + e.message);
          }
        }
      }
      await Promise.all([worker(), worker(), worker()]);
      const expired = store.prune();
      return { count, errors, expired };
    } finally {
      reloading = false;
    }
  }
  function stopWatching() {
    generation++;
    clearTimeout(rescan);
    watcher?.close();
    watcher = null;
  }
  function watchVault(initial = false) {
    stopWatching();
    const v = store.get("vault");
    if (!v || v.auto === false) return;
    const ticket = generation;
    let scanning = false,
      again = false;
    const update = async () => {
      if (scanning) {
        again = true;
        return;
      }
      if (ticket !== generation) return;
      scanning = true;
      try {
        const r = await vault.scanAsync();
        if (ticket !== generation) return;
        if (r.count || r.pathsChanged || r.errors.length)
          refresh(
            r.errors.length ? "资料库有文件需要检查" : "已同步资料库变化",
          );
      } catch (e) {
        if (ticket === generation) notify("资料库自动刷新暂停 · " + e.message);
      } finally {
        scanning = false;
        if (again && ticket === generation) {
          again = false;
          rescan = setTimeout(update, 1400);
        }
      }
    };
    try {
      const root = fs.realpathSync(v.root);
      if (root !== v.root) throw Error("目录已变化");
      watcher = fs.watch(
        root,
        { recursive: true, persistent: false },
        (_, file) => {
          if (
            file &&
            (file.split(/[\\/]/).some((n) => n.startsWith(".")) ||
              !/\.(md|canvas|base|png|jpe?g|pdf|webp)$/i.test(file))
          )
            return;
          clearTimeout(rescan);
          rescan = setTimeout(update, 1200);
        },
      );
      watcher.on("error", () => {
        notify("自动刷新不可用，请手动扫描");
        stopWatching();
      });
      if (initial) rescan = setTimeout(update, 1200);
    } catch {
      notify("资料库目录暂时不可用，请手动扫描");
    }
  }
  // Only accepted public submissions may enter background processing.
  const pendingTerms = new Map();
  let termController, interrupted;
  function stopTerms() {
    interrupted = null;
    pendingTerms.clear();
    termController?.abort();
  }
  function addTerms(ids, owner) {
    if (!store.get("autoTerms") || !codex()) return;
    for (const id of ids) pendingTerms.set(id, owner);
    return drainTerms();
  }
  async function drainTerms() {
    if (controller || termController || !pendingTerms.size) return;
    const job = new AbortController();
    termController = job;
    try {
      const { cards, requestTerms } = require("./glossary.cjs");
      while (
        pendingTerms.size &&
        !job.signal.aborted &&
        store.get("autoTerms") &&
        codex()
      ) {
        const rows = store.publicRows();
        const batch = new Map([...pendingTerms].slice(0, 52));
        const news = rows.filter(
          (x) =>
            x.kind === "event" &&
            batch.has(x.id) &&
            store.owner(x.id) === batch.get(x.id),
        );
        for (const id of batch.keys()) pendingTerms.delete(id);
        if (!news.length) continue;
        interrupted = batch;
        const c = codex();
        try {
          const answer = await chatgpt({
            model: c.model,
            effort: selectedEffort(c),
            messages: requestTerms(news, rows),
            signal: job.signal,
          });
          if (job.signal.aborted || !store.get("autoTerms") || !codex()) break;
          const items = cards(answer, news, store.publicRows(), c.model);
          if (items.length) {
            store.put({ version: 1, items }, "auto-terms", false);
            refresh("已补充 " + items.length + " 个概念");
          }
        } catch (e) {
          if (!job.signal.aborted)
            refresh("新闻已收录，概念补充失败：" + e.message);
        }
      }
    } catch (e) {
      if (!job.signal.aborted)
        refresh("新闻已收录，概念补充失败：" + e.message);
    } finally {
      interrupted = null;
      termController = null;
      if (job.signal.aborted && !controller && pendingTerms.size)
        void drainTerms();
    }
  }
  const actions = {
    save,
    run,
    cancel: () => {
      controller?.abort();
      stopTerms();
    },
    connect,
    listModels: async (id) => {
      if (id !== "codex") return ai.list(configs()[id], safeStorage);
      const { choices, efforts } = await chatgpt({ mode: "status" });
      if (codex())
        store.set("models", {
          ...configs(),
          codex: { ...codex(), choices, efforts },
        });
      return choices;
    },
    chooseEffort: ({ model, effort }) => {
      const all = configs(),
        c = all.codex;
      if (
        !c ||
        model !== c.model ||
        (effort !== "" && !c.efforts?.[model]?.includes(effort))
      )
        throw Error("当前模型不支持该推理强度，请刷新模型列表");
      c.effortByModel = { ...c.effortByModel, [model]: effort };
      store.set("models", all);
    },
    chooseModel: ({ id, model }) => {
      const all = configs();
      if (
        !all[id] ||
        typeof model !== "string" ||
        !model.trim() ||
        model.length > 128
      )
        throw Error("模型不可用");
      if (id === "codex" && !all[id].choices.includes(model))
        throw Error("请刷新模型");
      all[id].model = model;
      store.set("models", all);
      store.set("active", id);
    },
    appearance: (dark) => {
      if (process.platform === "win32")
        win().setTitleBarOverlay({
          color: dark ? "#181818" : "#fafafa",
          symbolColor: dark ? "#fafafa" : "#1b1b1b",
          height: 42,
        });
    },
    inspectVault: async (write) => {
      const { filePaths, canceled } = await dialog.showOpenDialog(win(), {
        title: write
          ? "选择资料库目录，写入 iWonder 子目录"
          : "选择已有 Obsidian 资料库",
        properties: ["openDirectory", "createDirectory"],
      });
      if (!canceled) return vault.inspectAsync(filePaths[0], write);
      return null;
    },
    mountVault: () => {
      const r = vault.mount();
      flushVault();
      watchVault();
      return r;
    },
    scanVault: async () => {
      const r = await vault.scanAsync();
      r.written = flushVault();
      return r;
    },
    vaultWrite: (value) => {
      const v = store.get("vault");
      if (!v) throw Error("请先连接资料库");
      store.set("vault", { ...v, write: value === true });
      if (value) flushVault();
    },
    detachVault: () => {
      stopWatching();
      clearTimeout(vaultTimer);
      vault.detach();
    },
    vaultAuto: (auto) => {
      const v = store.get("vault");
      if (v) {
        store.set("vault", { ...v, auto: auto === true });
        watchVault(auto);
      }
    },
    vaultResolve: (id) => {
      const out = vault.resolve(id);
      flushVault();
      return out;
    },
    vaultAttachment: (arg) => vault.attachment(arg),
    openVault: async (id) => {
      const v = store.get("vault");
      if (!v) throw Error("请先连接资料库");
      if (!id) {
        const msg = await shell.openPath(v.root);
        if (msg) throw Error("请检查资料库路径");
      } else
        await shell.openExternal(
          "obsidian://open?path=" + encodeURIComponent(vault.file(id)),
        );
    },
    dictionary: (word) => {
      if (!/^[a-zA-Z' -]{1,90}$/.test(word)) throw Error("请选择英文词组");
      return shell.openExternal("eudic://dict/" + encodeURIComponent(word));
    },
    trustFolder: (value) => {
      sweep = undefined;
      store.set("trustedFolder", value === true);
      return autoFolder();
    },
    reload,
    review: (id) => {
      const row = (store.get("queue") || []).find((q) => q.id === id);
      if (!row) throw Error("已处理");
      return preview(row.data, {
        owner: row.owner,
        queue: id,
        allowUpdate: row.allowUpdate,
      });
    },
    discard: (id) =>
      store.set(
        "queue",
        (store.get("queue") || []).filter((q) => q.id !== id),
      ),
    versions: (id) =>
      (store.get("versions") || []).filter((v) => v.item.id === id),
    revert: ({ id, time }) => {
      const x = (store.get("versions") || []).find(
        (v) => v.item.id === id && v.time === time,
      );
      if (!x) throw Error("无此版本");
      return preview(
        { version: 1, items: [x.item] },
        { owner: store.owner(id) },
      );
    },
  };
  return {
    actions,
    addTerms,
    stopTerms,
    expose,
    flushVault,
    autoFolder,
    reload,
    watchVault,
    stopWatching,
  };
}
module.exports = { services };
