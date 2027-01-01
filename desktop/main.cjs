const {
  app,
  BrowserWindow,
  ipcMain,
  safeStorage,
  dialog,
  nativeImage,
  shell,
  session,
  Menu,
} = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { openStore, markdown, mergeProgress } = require("./core.cjs");
const { agent } = require("./agent.cjs");
const ai = require("./provider.cjs");
const seed = require("./seed.json");
const root = path.resolve(__dirname, "..");
const entry = pathToFileURL(path.join(root, "dist/index.html")).href;
const test = process.argv.find((x) => x.startsWith("--iw-test="));
if (test) {
  app.setPath("userData", test.slice(10));
  if (process.platform === "darwin") app.setActivationPolicy("accessory");
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  let win,
    store,
    api,
    svc,
    watch,
    account,
    syncWatch,
    notice = "",
    pending;
  let pendingId = 0;
  const refresh = (msg) =>
    win && !win.isDestroyed() && win.webContents.send("update", msg);
  const configs = () => store.get("models") || {};
  const today = () => new Date().toLocaleDateString("sv-SE");
  const folder = () => store.get("folder");
  function incoming(limit = 100) {
    if (!folder()) return [];
    try {
      return fs
        .readdirSync(folder(), { withFileTypes: true })
        .filter((x) => x.isFile() && /\.(json|md)$/i.test(x.name))
        .map((x) => x.name)
        .sort()
        .reverse()
        .slice(0, limit);
    } catch {
      notice = "投递目录暂时不可用";
      return [];
    }
  }
  const state = () => {
    const enabled = store.get("fetchCovers") === true;
    publicNews = new Set(
      enabled
        ? store
            .publicRows()
            .filter((x) => x.kind === "event" && x.url && !x.image)
            .map((x) => x.url)
        : [],
    );
    const snapshot = store.snapshot();
    snapshot.items = readings
      .decorate(snapshot.items)
      .map((x) =>
        x.id.startsWith("feed-") && store.owner(x.id) === "rss"
          ? { ...x, rssSource: true }
          : x,
      );
    return {
      fetchCovers: enabled,
      autoTerms: store.get("autoTerms") === true,
      ...snapshot,
      ...svc.expose(),
      cloud: account.info(),
      active: store.get("active"),
      agent: {
        ...api.info(),
        tool: app.getAppPath().endsWith(".asar")
          ? path.join(
              path.dirname(app.getAppPath()),
              "agent",
              "iwonder-mcp.cjs",
            )
          : path.join(root, "scripts", "mcp.cjs"),
      },
      folder: folder(),
      files: incoming(),
      notice,
    };
  };
  async function saveAs(defaultPath, content) {
    const { filePath } = await dialog.showSaveDialog(win, { defaultPath });
    if (!filePath) return false;
    await fs.promises.writeFile(filePath, content, {
      encoding: "utf8",
      mode: 0o600,
    });
    return true;
  }
  function preview(data, opts = {}) {
    pending = null;
    pendingId++;
    if (data?.format === "iwonder-progress-1") {
      const snapshot = store.snapshot();
      const { stats } = mergeProgress(data, snapshot.items, snapshot.library);
      pending = { progress: data };
      return { ...stats, pendingId };
    }
    if (data?.format === "iwonder-1") {
      pending = { backup: store.checkBackup(data) };
      return { pendingId, backup: true, count: data.items?.length };
    }
    const plan = store.plan(data, opts.owner);
    if (plan.updates && opts.allowUpdate === false)
      throw Error("此授权只能新增内容，不能覆盖已有条目");
    pending = { data, plan, ...opts };
    return { ...plan, pendingId };
  }
  async function readFile(name) {
    let file;
    if (name) {
      if (!incoming().includes(name)) throw Error("文件已变动，请刷新");
      file = path.join(folder(), name);
    } else {
      const r = await dialog.showOpenDialog(win, {
        properties: ["openFile"],
        filters: [{ name: "内容包或备份", extensions: ["json", "md"] }],
      });
      if (r.canceled) return null;
      file = r.filePaths[0];
    }
    if (fs.statSync(file).size > 128 * 1024 * 1024)
      throw Error("文件超过 128 MiB");
    const raw = (await fs.promises.readFile(file, "utf8")).replace(
      /^\uFEFF/,
      "",
    );
    if (/\.md$/i.test(file))
      return preview(markdown(raw, path.parse(file).name, today()), {
        owner: "private",
      });
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw Error("JSON 格式有误，请检查文件");
    }
    if (name && parsed?.format) throw Error("请通过本机文件选择器恢复备份");
    return preview(parsed);
  }
  const publisher =
    process.platform === "darwin" &&
    require("./local-cli.cjs").localCli(
      test ? app.getPath("userData") : app.getPath("home"),
      app.getPath("userData"),
      app.getAppPath().endsWith(".asar")
        ? path.join(process.resourcesPath, "agent", "iwonder-cli.cjs")
        : path.join(root, "scripts", "client.cjs"),
    );
  async function startPublisher() {
    if (!publisher) throw Error("仅支持 Mac");
    await api.start();
    try {
      api.localPublisher(publisher.start(Number(new URL(api.info().url).port)));
      store.set("localPublisher", true);
    } catch (e) {
      if (!api.info().grants.length) api.stop();
      throw e;
    }
  }
  function stopPublisher() {
    api.localPublisher(null);
    store.set("localPublisher", false);
    publisher.stop(true);
  }
  const readCover = require("./covers.cjs").covers(
    path.join(app.getPath("userData"), "covers-v1"),
  );
  const readings = require("./reading.cjs").library(
    path.join(app.getPath("userData"), "readings-v1"),
    { nativeImage },
  );
  let publicNews = new Set();
  const actions = {
    readingImage: readings.image,
    loadReading: async (id) => {
      const x = store.publicRows().find((x) => x.id === id);
      if (!x?.url || store.owner(id) !== "rss")
        throw Error("仅支持公开订阅文章");
      await readings.fetchArticle(
        x,
        () =>
          store.owner(id) === "rss" &&
          store
            .publicRows()
            .some((y) => y.id === id && y.url === x.url && y.body === x.body),
        () => refresh("reading-ready"),
      );
      return true;
    },
    cachedCover: (url) =>
      readCover(
        url,
        () => store.get("fetchCovers") === true && publicNews.has(url),
      ),
    fetchCovers: (enabled) => store.set("fetchCovers", enabled === true),
    autoTerms: (enabled) => {
      if (enabled !== true) svc.stopTerms();
      store.set("autoTerms", enabled === true);
    },
    startPublisher,
    setLocalAutoCollect: (enabled) => api.setLocalAutoCollect(enabled),
    introducePublisher: async () => {
      if (!api.info().grants.some((g) => g.id === "local-cli"))
        throw Error("请先启用 Mac 供稿接口");
      const message =
        "请在我的 Mac 上运行 ~/.local/bin/iwonder 了解供稿接口。以后我说给 iWonder 供稿时，先用这个命令读取最新要求，再按接口提交。现在只检查连接，不投递、不创建定时任务。";
      await shell.openExternal(
        "grokbot://app/v1/prompt?text=" + encodeURIComponent(message),
      );
    },
    state,
    feed: async (spec) =>
      require("./fetch-feed.cjs").fetchFeed(spec, store.rows()),
    select: (items) => preview({ version: 1, items }, { owner: "rss" }),

    external: async (url) => {
      const u = new URL(url);
      if (
        ["http:", "https:"].includes(u.protocol) &&
        !u.username &&
        !u.password
      )
        await shell.openExternal(u.href);
    },
    model: (data) => {
      const m = configs();
      m[data.id] = ai.configure(data, m[data.id], safeStorage);
      store.set("models", m);
      store.set("active", data.id);
    },
    activate: (id) => {
      if (Object.hasOwn(configs(), id)) store.set("active", id);
    },
    remove: (id) => {
      const m = configs();
      delete m[id];
      if (id === "codex") actions.autoTerms(false);
      store.set("models", m);
      if (store.get("active") === id)
        store.set("active", Object.keys(m)[0] || null);
    },

    grant: async ({ name, read, trusted, update }) => {
      await api.start();
      notice = "";
      return api.grant(name, read, trusted, update);
    },
    revoke: (id) => {
      if (publisher && id === "local-cli") stopPublisher();
      else api.revoke(id);
      if (!api.info().grants.length) api.stop();
    },
    folder: async (clear) => {
      if (clear) {
        store.set("folder", null);
        store.set("trustedFolder", false);
        store.set("seenFolder", {});
      } else {
        const r = await dialog.showOpenDialog(win, {
          properties: ["openDirectory"],
        });
        if (!r.canceled) {
          store.set("folder", r.filePaths[0]);
          store.set("trustedFolder", false);
          store.set("seenFolder", {});
        }
      }
      notice = "";
    },
    readFile,
    import: (token) => {
      if (!pending || token !== pendingId) throw Error("请重新预览文件");
      if (pending.progress) {
        const snapshot = store.snapshot();
        store.save(
          mergeProgress(pending.progress, snapshot.items, snapshot.library)
            .next,
        );
      } else if (pending.backup) {
        if (account.isSyncing())
          throw Error("正在同步，请在同步结束后恢复备份");
        const before = JSON.stringify({
          format: "iwonder-1",
          ...store.snapshot(),
        });
        const file = path.join(app.getPath("userData"), "before-restore.json");
        const temp = file + "." + require("node:crypto").randomUUID();
        try {
          fs.writeFileSync(temp, before, { flag: "wx", mode: 0o600 });
          fs.renameSync(temp, file);
        } finally {
          fs.rmSync(temp, { force: true });
        }
        svc.actions.cancel();
        svc.stopWatching();
        if (publisher && store.get("localPublisher")) stopPublisher();
        store.restore(pending.backup);
        api.stop();
      } else {
        if (
          JSON.stringify(store.plan(pending.data, pending.owner)) !==
          JSON.stringify(pending.plan)
        )
          throw Error("内容有更新，请重新预览");
        const saved = store.put(
          pending.data,
          pending.owner,
          pending.allowUpdate,
        );
        if (pending.queue && saved.added)
          svc.addTerms(
            pending.data.items.map((x) => x.id),
            pending.owner,
          );
        if (pending.keep)
          svc.actions.save({
            kept: [
              ...new Set([
                ...(store.get("library").kept || []),
                ...pending.data.items.map((x) => x.id),
              ]),
            ],
          });
        if (pending.queue) svc.actions.discard(pending.queue);
      }
      pending = null;
    },
    portable: () =>
      saveAs(
        "iWonder-" + today() + ".html",
        require("./portable.cjs").portable(
          path.join(root, "dist"),
          store.publicRows(),
        ),
      ),
    backup: () =>
      saveAs(
        "iWonder-" + today() + ".json",
        JSON.stringify({ format: "iwonder-1", ...store.snapshot() }, null, 2),
      ),
    export: () => {
      const titles = new Map(store.rows().map((x) => [x.id, x.title]));
      return saveAs(
        "iWonder-notes.md",
        store
          .get("library")
          .notes.map((n) => {
            const title = titles.get(n.ref) || n.topic || "随手记";
            return (
              "## " +
              title +
              " · " +
              new Date(n.time).toISOString().slice(0, 10) +
              "\n\n" +
              (n.quote
                ? "> " + n.quote.replaceAll("\n", "\n> ") + "\n\n"
                : "") +
              n.text
            );
          })
          .join("\n\n---\n\n"),
      );
    },
  };
  function create() {
    win = new BrowserWindow({
      width: 1350,
      height: 920,
      minWidth: 360,
      minHeight: 560,
      show: false,
      ...(test && process.platform === "darwin"
        ? { focusable: false, hiddenInMissionControl: true }
        : {}),
      title: "iWonder",
      autoHideMenuBar: true,
      backgroundColor: "#fafafa",
      titleBarStyle: "hidden",
      ...(process.platform === "darwin"
        ? { trafficLightPosition: { x: 15, y: 14 } }
        : {
            titleBarOverlay: {
              color: "#fafafa",
              symbolColor: "#1b1b1b",
              height: 42,
            },
          }),
      icon: path.join(root, "dist/icon.png"),
      webPreferences: {
        offscreen: !!test,
        backgroundThrottling: !test,
        preload: path.join(__dirname, "preload.cjs"),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (e) => e.preventDefault());
    win.once("ready-to-show", () => {
      if (!test) win.show();
    });
    win.on("closed", () => {
      win = null;
      svc.actions.cancel();
    });
    win.loadURL(entry);
  }
  app.on("second-instance", (_event, argv) => {
    if (test || argv.some((arg) => arg.startsWith("--iw-test="))) return;
    if (!win && app.isReady() && svc) return create();
    if (win) {
      win.restore();
      win.show();
      win.focus();
    }
  });
  app
    .whenReady()
    .then(async () => {
      if (process.platform !== "darwin") Menu.setApplicationMenu(null);
      else {
        app.setName("iWonder");
        if (!test) app.dock?.setIcon(path.join(root, "dist/icon.png"));
      }
      session.defaultSession.setPermissionRequestHandler((_, __, done) =>
        done(false),
      );
      store = openStore(
        path.join(app.getPath("userData"), "reader.sqlite"),
        seed,
      );
      svc = require("./services.cjs").services({
        store,
        recommend: readings.recommend,
        safeStorage,
        shell,
        dialog,
        win: () => win,
        refresh,
        notify: (t) => {
          notice = t;
        },
        incoming,
        preview,
        configs,
        folder,
        today,
      });
      account = require("./account.cjs").account({
        store,
        safeStorage,
        refresh,
        notify: (s) => {
          notice = s;
        },
        flushVault: svc.flushVault,
      });
      Object.assign(actions, svc.actions, account.actions);
      actions.reload = async () => {
        const res = await svc.reload();
        if (account.info()?.auto)
          try {
            const synced = await account.actions.sync();
            res.count += synced.delivered;
            res.errors.push(...synced.errors);
          } catch (e) {
            res.errors.push(e.message);
          }
        return res;
      };
      store.prune();
      api = agent(store, refresh, test ? 0 : 47831, svc.addTerms);
      if (publisher && store.get("localPublisher")) {
        try {
          await startPublisher();
        } catch (e) {
          notice = "Mac 供稿接口未启动：" + e.message;
        }
      }
      if (api.info().grants.length)
        try {
          await api.start();
        } catch {
          notice = "本机端口 47831 被占用，Agent 接口未启动";
        }
      ipcMain.handle("iw", async (event, name, arg) => {
        if (
          !win ||
          event.senderFrame !== win.webContents.mainFrame ||
          event.senderFrame.url !== entry ||
          !Object.hasOwn(actions, name)
        )
          return { error: "请求无效" };
        try {
          return { value: await actions[name](arg) };
        } catch (e) {
          return {
            error:
              e.code === "EADDRINUSE"
                ? "本机端口 47831 被占用"
                : e.message || "操作失败",
          };
        }
      });
      create();
      svc.watchVault(true);
      function auto() {
        try {
          if (svc.autoFolder()) refresh();
        } catch (e) {
          notice = e.message;
        }
      }
      syncWatch = setInterval(account.background, 120000);
      syncWatch.unref();
      account.background();
      watch = setInterval(auto, 30000);
      watch.unref();
      auto();
      if (store.get("library").prefs?.autoFeeds)
        svc
          .reload()
          .then((r) => {
            if (r.errors.length) notice = r.errors.join(" · ");
            refresh("订阅已刷新");
          })
          .catch((e) => {
            notice = e.message;
          });
      app.on("activate", () => {
        if (!test && !win) create();
      });
    })
    .catch((err) => {
      if (test) console.error(err);
      else dialog.showErrorBox("iWonder 无法启动", err.message);
      app.quit();
    });
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
  app.on("will-quit", () => {
    clearInterval(watch);
    clearInterval(syncWatch);
    svc?.stopWatching();
    svc?.flushVault();
    if (publisher && store?.get("localPublisher")) {
      try {
        publisher.stop();
      } catch {
        /* The next session rotates the key. */
      }
    }
    api?.stop();
    store?.close();
  });
}
