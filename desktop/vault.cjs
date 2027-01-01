const fs = require("node:fs"),
  path = require("node:path"),
  YAML = require("yaml"),
  { createHash, randomUUID } = require("node:crypto");
const {
  Worker,
  isMainThread,
  workerData,
  parentPort,
} = require("node:worker_threads");
const hash = (s) => createHash("sha256").update(s).digest("hex");
const inside = (root, file) => {
  const rel = path.relative(root, file);
  return rel && !rel.startsWith("..") && !path.isAbsolute(rel);
};
const words = (v) =>
  (Array.isArray(v) ? v : v ? [v] : [])
    .filter((x) => typeof x === "string" && x.trim())
    .map((x) => x.trim().slice(0, 120));
function parse(raw) {
  const match = raw.match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  const meta = match ? YAML.parse(match[1], { maxAliasCount: 20 }) : {};
  return { meta: meta || {}, body: raw.slice(match?.[0].length || 0).trim() };
}
function index(root) {
  const files = [],
    extras = [],
    errors = [];
  function walk(dir) {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (e) {
      if (dir === root) throw e;
      errors.push(path.relative(root, dir) + " · 无法读取目录");
      return;
    }
    for (const e of entries) {
      if (e.name.startsWith(".") || e.isSymbolicLink()) continue;
      const file = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (e.name !== "node_modules") walk(file);
        continue;
      }
      if (!e.isFile()) continue;
      const rel = path.relative(root, file).split(path.sep).join("/");
      if (!/\.md$/i.test(e.name)) {
        if (/\.(canvas|base|png|jpeg|jpg|pdf|webp)$/i.test(e.name))
          extras.push(rel);
        continue;
      }
      try {
        if (fs.statSync(file).size > 2500000) throw Error("文件过大");
        const raw = fs.readFileSync(file, "utf8"),
          parsed = parse(raw),
          { meta } = parsed;
        const marker =
          meta.iwonder_id &&
          parsed.body.match(
            /\n\n<!-- iwonder:source -->\r?\n> \[!quote\]- 原文\r?\n([\s\S]+)$/,
          );
        const body = marker ? parsed.body.slice(0, marker.index) : parsed.body;
        const original = marker
          ? marker[1].replace(/^> ?/gm, "").slice(0, 500000)
          : undefined;
        if (
          !body ||
          body.length >
            (meta.type === "note" && meta.iwonder_id ? 100000 : 60000)
        )
          throw Error("空文件或超过字数限制");
        const title = (words(meta.title)[0] || e.name.slice(0, -3)).slice(
          0,
          120,
        );
        const aliases = words(meta.aliases || meta.alias).slice(0, 100);
        const topics = words(meta.topics || meta.tags).slice(0, 10);
        const id = "vault-" + hash(root + "::" + rel).slice(0, 28);
        const item = {
          id,
          original,
          kind: meta.type === "concept" ? "concept" : "article",
          title,
          aliases,
          topics: topics.length
            ? topics
            : [
                rel.includes("/")
                  ? rel.split("/")[0].slice(0, 120)
                  : "我的资料",
              ],
          summary:
            body
              .replace(/^#.*\n/, "")
              .trim()
              .slice(0, 160) || title,
          body,
          source: "Obsidian",
          links: [],
        };
        files.push({
          item,
          rel,
          digest: hash(raw),
          managed: false,
          claimed: meta.iwonder_id,
          note: meta.type === "note",
        });
      } catch (e) {
        errors.push(rel + " · " + e.message.slice(0, 90));
      }
    }
  }
  walk(root);
  const map = new Map(),
    paths = new Map(files.map((f) => [f.rel.slice(0, -3), f.item.id]));
  for (const { rel, item } of files)
    for (const name of new Set([
      rel.slice(0, -3),
      path.basename(rel, ".md"),
      item.title,
      ...item.aliases,
    ]))
      map.set(name, map.has(name) ? null : item.id);
  for (const { item, rel } of files) {
    const lookup = (link) => {
      let name = link.trim().replace(/\.md$/i, "");
      try {
        name = decodeURIComponent(name);
      } catch {}
      return (
        paths.get(
          path.posix.normalize(path.posix.join(path.posix.dirname(rel), name)),
        ) ||
        paths.get(name) ||
        map.get(name)
      );
    };
    const refs = [
      ...[...item.body.matchAll(/\[\[([^\]|#]+)(?:[^\]]*)\]\]/g)].map((m) =>
        lookup(m[1]),
      ),
      ...[
        ...item.body.matchAll(/\[[^\]]+\]\(([^)#?]+\.md)(?:#[^)]*)?\)/gi),
      ].map((m) => lookup(m[1])),
    ].filter((k) => k && k !== item.id);
    item.refs = [...new Set(refs)].slice(0, 100);
  }
  return { files, extras, errors };
}
function indexAsync(root) {
  return new Promise((resolve, reject) => {
    const job = new Worker(__filename, { workerData: { mode: "index", root } });
    job.once("error", reject);
    job.once("message", resolve);
    job.once("exit", (status) => {
      if (status) reject(Error("资料索引中断"));
    });
  });
}
if (!isMainThread && workerData?.mode === "index")
  parentPort.postMessage(index(workerData.root));
function createVault(store) {
  let staged;
  function inspect(dir, write, batch) {
    const root = fs.realpathSync(dir),
      { files, extras, errors } = batch || index(root);
    staged = { root, write, files, extras, errors };
    return {
      root,
      write,
      count: files.length,
      extras: extras.length,
      errors: errors.slice(0, 12),
      names: files.slice(0, 5).map((f) => f.rel),
    };
  }
  function mount() {
    if (!staged) throw Error("请选择资料库");
    const batch = staged,
      { root, write } = staged;
    staged = null;
    const prev = store.get("vault");
    if (prev && prev.root !== root) throw Error("请先断开当前目录");
    const history = store.get("vaultHistory") || {};
    store.set("vault", {
      root,
      write,
      records: prev?.records || history[hash(root)] || {},
      extras: [],
    });
    try {
      return scan(batch);
    } catch (e) {
      store.set("vault", prev);
      throw e;
    }
  }
  function scan(batch) {
    const v = store.get("vault");
    if (!v) throw Error("尚未挂载");
    if (fs.realpathSync(v.root) !== v.root)
      throw Error("目录已变化，请重新挂载");
    const { files, extras, errors } = batch || index(v.root),
      old = new Map(store.rows().map((x) => [x.id, x]));
    const byPath = new Map(
      Object.entries(v.records).map(([id, r]) => [r.rel, id]),
    );
    const match = new Map();
    for (const [id, r] of Object.entries(v.records))
      match.set(r.digest, match.has(r.digest) ? null : id);
    const remap = new Map(),
      seen = new Set(),
      accepted = [];
    const concepts = new Set(
      [...old.values()].filter((x) => x.kind === "concept").map((x) => x.title),
    );
    for (const f of files) {
      const x = f.item;
      const moved = match.get(f.digest),
        prior =
          byPath.get(f.rel) ||
          (moved && !fs.existsSync(path.join(v.root, v.records[moved].rel))
            ? moved
            : null);
      if (prior) {
        remap.set(x.id, prior);
        x.id = prior;
        f.managed = !!v.records[prior].managed && f.rel.startsWith("iWonder/");
        if (f.managed && f.claimed !== prior) {
          errors.push(f.rel + " · 文件标识有变化，已跳过");
          continue;
        }
      }
      if (
        seen.has(x.id) ||
        (old.has(x.id) &&
          !Object.hasOwn(v.records, x.id) &&
          store.owner(x.id) !== "vault")
      ) {
        errors.push(f.rel + " · ID 冲突");
        continue;
      }
      if (x.body.length > 60000 && !(f.managed && f.note)) {
        errors.push(f.rel + " · 超过六万字");
        continue;
      }
      seen.add(x.id);
      if (
        x.kind === "concept" &&
        concepts.has(x.title) &&
        old.get(x.id)?.title !== x.title
      )
        x.kind = "article";
      if (x.kind === "concept") concepts.add(x.title);
      accepted.push(f);
    }
    const library = store.get("library"),
      changed = [],
      records = { ...v.records },
      conflicts = [];
    let notesChanged = 0;
    const noteIds = new Set(
      accepted.filter((f) => f.managed && f.note).map((f) => f.item.id),
    );
    for (const f of accepted) {
      const x = f.item,
        prior = v.records[x.id];
      if (
        prior &&
        prior.rel !== f.rel &&
        fs.existsSync(path.join(v.root, prior.rel))
      ) {
        errors.push(f.rel + " · 重复路径");
        continue;
      }
      if (f.managed && f.note) {
        const n = library.notes.find((n) => n.id === x.id);
        if (n && prior && f.digest !== prior.digest) {
          if (prior.local !== hash(n.text)) {
            conflicts.push({ id: x.id, rel: f.rel });
            errors.push(f.rel + " · 两端笔记都变更，保留两个版本");
            continue;
          }
          notesChanged++;
          n.text = x.body;
          n.time = Date.now();
          prior.local = hash(n.text);
        }
        if (!n) continue;
      } else {
        x.refs = x.refs
          .map((id) => remap.get(id) || id)
          .filter((k) => !noteIds.has(k) && (seen.has(k) || old.has(k)));
        const prev = old.get(x.id);
        if (
          prev &&
          f.managed &&
          prior?.local &&
          prior.local !== hash(prev.body) &&
          prior.digest !== f.digest
        ) {
          errors.push(f.rel + " · 双端冲突");
          continue;
        }
        if (
          !prev ||
          !prior ||
          prior.digest !== f.digest ||
          (!f.managed && JSON.stringify(prev.refs) !== JSON.stringify(x.refs))
        )
          changed.push(
            prev && f.managed
              ? {
                  ...prev,
                  body: x.body,
                  original: x.original,
                  title: x.title,
                  aliases: x.aliases,
                  topics: x.topics,
                }
              : x,
          );
      }
      records[x.id] = {
        ...prior,
        rel: f.rel,
        digest: f.digest,
        managed: f.managed,
        missing: false,
      };
      if (changed.at(-1)?.id === x.id) records[x.id].local = hash(x.body);
    }
    for (const [key, rec] of Object.entries(records))
      if (!seen.has(key) && !fs.existsSync(path.join(v.root, rec.rel)))
        rec.missing = true;
    if (changed.length) store.syncItems(changed);
    store.save(library);
    const pathsChanged =
      JSON.stringify(records) !== JSON.stringify(v.records) ||
      JSON.stringify(extras) !== JSON.stringify(v.extras);
    store.set("vault", {
      ...v,
      records,
      extras,
      conflicts,
      errors: errors.slice(0, 30),
    });
    return {
      count: changed.length + notesChanged,
      pathsChanged,
      errors: errors.slice(0, 10),
    };
  }
  function writeAll() {
    const v = store.get("vault");
    if (!v?.write) return 0;
    const root = path.join(v.root, "iWonder");
    if (fs.realpathSync(v.root) !== v.root) throw Error("资料库路径已变化");
    if (!fs.existsSync(root)) fs.mkdirSync(root);
    if (fs.realpathSync(root) !== root) throw Error("跳过重定向目录");
    const l = store.get("library"),
      kept = new Set(l.kept || []);
    const entries = [
      ...l.notes
        .filter((n) => n.text.trim())
        .map((n) => ({
          id: n.id,
          title: n.text.trim().split("\n")[0].slice(0, 60),
          kind: "note",
          body: n.text,
          ref: n.ref,
          quote: n.quote,
          topics: n.topic ? [n.topic] : [],
        })),
      ...store.rows().filter((x) => kept.has(x.id)),
    ];
    let count = 0;
    const failures = [];
    const slug = (t) =>
      t
        .replace(/[<>:"/\\|?*\x00-\x1f#^[\]]/g, "-")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 40);
    const paths = new Map(
      entries.map((x) => [
        x.id,
        v.records[x.id]?.rel ||
          "iWonder/" +
            x.kind +
            "-" +
            (slug(x.title) || "untitled") +
            "-" +
            x.id +
            ".md",
      ]),
    );
    for (const x of entries) {
      try {
        const rec = Object.hasOwn(v.records, x.id) ? v.records[x.id] : null;
        if ((rec && !rec.managed) || rec?.local === hash(x.body)) continue;
        const rel = paths.get(x.id),
          file = path.resolve(v.root, rel);
        if (
          !inside(root, file) ||
          !fs.existsSync(path.dirname(file)) ||
          fs.realpathSync(path.dirname(file)) !== path.dirname(file)
        )
          continue;
        if (rec && !fs.existsSync(file))
          throw Error("外部文件已移动或删除，请先刷新资料库：" + rel);
        if (
          fs.existsSync(file) &&
          (!rec ||
            fs.lstatSync(file).isSymbolicLink() ||
            hash(fs.readFileSync(file)) !== rec.digest)
        ) {
          throw Error("外部文件已变更，请先刷新资料库：" + rel);
        }
        const header =
          rec && fs.existsSync(file)
            ? fs
                .readFileSync(file, "utf8")
                .match(/^---\r?\n[\s\S]*?\r?\n---\r?\n/)?.[0]
            : null;
        const linked = [
          ...new Set(
            [...(x.links || []), ...(x.refs || []), x.ref].filter(Boolean),
          ),
        ]
          .map((id) => paths.get(id) || v.records[id]?.rel)
          .filter(Boolean)
          .map((name) => "[[" + name.slice(0, -3) + "]]");
        const original = x.original
          ? "\n\n<!-- iwonder:source -->\n> [!quote]- 原文\n> " +
            x.original.replace(/\r?\n/g, "\n> ")
          : "";
        const raw =
          (header ||
            "---\n" +
              YAML.stringify({
                iwonder_id: x.id,
                type: x.kind,
                title: x.title,
                topics: x.topics,
                aliases: x.aliases,
                source: x.url || x.source,
                ref: x.ref,
                quote: x.quote,
                links: x.links,
                related: linked.length ? linked : undefined,
                blocks: x.blocks,
              }) +
              "---\n") +
          x.body +
          original +
          "\n";
        if (rec) {
          const temp = path.join(root, "." + randomUUID() + ".tmp");
          fs.writeFileSync(temp, raw, { flag: "wx" });
          fs.renameSync(temp, file);
        } else fs.writeFileSync(file, raw, { flag: "wx" });
        v.records[x.id] = {
          rel,
          digest: hash(raw),
          local: hash(x.body),
          managed: true,
        };
        count++;
      } catch (e) {
        failures.push(e.message);
      }
    }
    store.set("vault", v);
    if (failures.length) throw Error(failures[0]);
    return count;
  }
  function info() {
    const v = store.get("vault");
    if (!v) return null;
    return {
      root: v.root,
      write: v.write,
      auto: v.auto !== false,
      conflicts: v.conflicts || [],
      paths: Object.fromEntries(
        Object.entries(v.records)
          .filter(([, r]) => !r.missing)
          .map(([k, r]) => [k, r.rel]),
      ),
      extras: v.extras,
      errors: v.errors,
    };
  }
  function file(arg) {
    const v = store.get("vault");
    const rel = v?.records[arg]?.rel || v?.extras.find((r) => r === arg);
    if (!rel) throw Error("资料未找到");
    const p = fs.realpathSync(path.join(v.root, rel));
    if (!inside(v.root, p)) throw Error("文件越界");
    return p;
  }
  async function attachment({ id, src }) {
    const v = store.get("vault"),
      doc = v?.records[id];
    if (
      !doc?.rel ||
      doc.missing ||
      typeof src !== "string" ||
      src.length > 1024
    )
      return null;
    let name;
    try {
      name = decodeURIComponent(src).replace(/\\/g, "/").trim();
    } catch {
      return null;
    }
    if (!/\.(png|jpe?g|webp)$/i.test(name) || /^[a-zA-Z]+:|^\/\/|\0/.test(name))
      return null;
    const relative = path.posix.normalize(
      path.posix.join(path.posix.dirname(doc.rel), name),
    );
    const matches = v.extras.filter((p) => path.posix.basename(p) === name);
    const selected = [
      relative,
      name.replace(/^\//, ""),
      ...(matches.length === 1 ? matches : []),
    ].find((p) => v.extras.includes(p));
    if (!selected) return null;
    const target = file(selected);
    if (
      target !== path.join(v.root, selected) ||
      fs.statSync(target).size > 12582912
    )
      return null;
    const bytes = await fs.promises.readFile(target);
    if (store.get("vault")?.root !== v.root || bytes.length > 12582912)
      return null;
    const type =
      bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"
        ? "png"
        : bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
          ? "jpeg"
          : bytes.toString("ascii", 0, 4) === "RIFF" &&
              bytes.toString("ascii", 8, 12) === "WEBP"
            ? "webp"
            : null;
    return type
      ? "data:image/" + type + ";base64," + bytes.toString("base64")
      : null;
  }
  async function inspectAsync(dir, write) {
    const root = fs.realpathSync(dir);
    return inspect(root, write, await indexAsync(root));
  }
  async function scanAsync() {
    const v = store.get("vault");
    if (!v || fs.realpathSync(v.root) !== v.root) throw Error("请先连接资料库");
    const batch = await indexAsync(v.root);
    const current = store.get("vault");
    if (
      current?.root !== v.root ||
      JSON.stringify(current.records) !== JSON.stringify(v.records)
    )
      throw Error("扫描期间资料发生变化，请重新扫描");
    return scan(batch);
  }
  function resolve(id) {
    const v = store.get("vault");
    const rec = v.records[id],
      l = store.get("library"),
      n = l.notes.find((n) => n.id === id);
    if (!n || !rec?.managed || !v.conflicts?.some((c) => c.id === id))
      throw Error("冲突已变化，请重新扫描");
    const raw = fs.readFileSync(file(id), "utf8"),
      { meta, body } = parse(raw);
    if (meta.iwonder_id !== id || !body || body.length > 100000)
      throw Error("文件格式有变化，请手动处理");
    const copy = { ...n, id: randomUUID(), time: Date.now() };
    l.notes.unshift(copy);
    n.text = body;
    n.time = Date.now();
    rec.local = hash(body);
    rec.digest = hash(raw);
    store.save(l);
    store.set("vault", {
      ...v,
      conflicts: v.conflicts.filter((c) => c.id !== id),
      errors: v.errors.filter((e) => !e.startsWith(rec.rel)),
    });
    return copy.id;
  }
  function detach() {
    const v = store.get("vault");
    if (v)
      store.set("vaultHistory", {
        ...(store.get("vaultHistory") || {}),
        [hash(v.root)]: v.records,
      });
    store.set("vault", null);
  }
  return {
    attachment,
    inspect,
    inspectAsync,
    mount,
    scan,
    scanAsync,
    writeAll,
    info,
    file,
    detach,
    resolve,
  };
}
module.exports = { createVault, index };
