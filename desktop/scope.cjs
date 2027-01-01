const { references } = require("./schema.cjs");
// Keep file-derived text and its descendants on this device, even after restoring a backup.
const isVault = (x) => x?.source === "Obsidian" || x?.id?.startsWith("vault-");
function dependencies(x) {
  return [
    ...references(x),
    ...(x.links || []),
    ...Object.keys(x.contexts || {}),
    x.origin,
  ].filter(Boolean);
}
// Remember where a synced item came from without granting local write access.
function syncedOwner(owner, previous) {
  if (previous) return previous;
  if (
    owner === "seed" ||
    owner === "rss" ||
    /^remote-[a-f0-9]{32}$/.test(owner)
  )
    return owner;
  return typeof owner === "string" &&
    /^(local-cli|auto-terms|folder-[a-f0-9]{32}|[a-f0-9-]{36})$/.test(owner)
    ? "synced:" + owner
    : "private";
}
function scope({ items, library: l = {}, owners = {} }, publicOnly = false) {
  const skip = new Set(),
    back = new Map();
  const local = (id) => {
    if (id) skip.add(id);
  };
  const edge = (source, id) => {
    if (!source) return;
    if (source.startsWith("vault-")) local(source);
    if (!back.has(source)) back.set(source, []);
    back.get(source).push(id);
  };
  for (const x of items) {
    if (
      isVault(x) ||
      x.localOnly ||
      owners[x.id] === "vault" ||
      (publicOnly &&
        (owners[x.id] === "private" ||
          owners[x.id]?.startsWith("synced:") ||
          x.source === "Markdown 导入" ||
          x.id.startsWith("md-")))
    )
      local(x.id);
    for (const id of dependencies(x)) edge(id, x.id);
  }
  for (const n of l.notes || []) {
    if (n.localOnly) local(n.id);
    edge(n.ref, n.id);
  }
  for (const c of l.chats || []) {
    if (c.localOnly) local(c.id);
    for (const m of c.messages)
      for (const source of m.sources || []) edge(source.id, c.id);
  }
  for (const id of skip) for (const k of back.get(id) || []) local(k);
  const topics = new Set(
    items.filter((i) => skip.has(i.id)).flatMap((i) => i.topics),
  );
  for (const i of items)
    if (!skip.has(i.id)) for (const name of i.topics) topics.delete(name);
  return { skip, topics };
}
function restoredOwners(items, seed) {
  const known = new Map(seed.map((x) => [x.id, JSON.stringify(x)]));
  return Object.fromEntries(
    items.map((x) => [
      x.id,
      isVault(x)
        ? "vault"
        : known.get(x.id) === JSON.stringify(x)
          ? "seed"
          : "private",
    ]),
  );
}
function expiredItems(items, l, times, now = Date.now()) {
  const protect = new Set([
    ...l.saved,
    ...(l.kept || []),
    ...l.notes.map((n) => n.ref),
    ...(l.words || []).map((w) => w.ref),
    ...l.inbox.map((t) => t.done),
    ...(l.chats || []).flatMap((c) =>
      c.messages.flatMap((m) => m.sources?.map((s) => s.id) || []),
    ),
  ]);
  for (const x of items) for (const k of references(x)) protect.add(k);
  return new Set(
    items
      .filter((x) => {
        const days = x.id.startsWith("feed-")
          ? l.prefs?.rss
          : l.prefs?.retention;
        return (
          days > 0 &&
          x.kind === "event" &&
          !isVault(x) &&
          times[x.id] > 0 &&
          !protect.has(x.id) &&
          now - times[x.id] > days * 86400000
        );
      })
      .map((x) => x.id),
  );
}
function cleanedLibrary(l, expired) {
  const trim = (items) => items.filter((id) => !expired.has(id));
  const valid = l.edition?.items.filter((x) => !expired.has(x.id));
  return {
    ...l,
    edition: valid?.length ? { ...l.edition, items: valid } : null,
    translations: Object.fromEntries(
      Object.entries(l.translations || {}).filter(([id]) => !expired.has(id)),
    ),
    history: trim(l.history),
    hidden: trim(l.hidden || []),
    positions: Object.fromEntries(
      Object.entries(l.positions || {}).filter(([id]) => !expired.has(id)),
    ),
    expiredFeeds: [
      ...new Set([
        ...[...expired].filter((id) => id.startsWith("feed-")),
        ...(l.expiredFeeds || []),
      ]),
    ].slice(0, 25000),
  };
}
module.exports = {
  syncedOwner,
  isVault,
  scope,
  restoredOwners,
  expiredItems,
  cleanedLibrary,
};
