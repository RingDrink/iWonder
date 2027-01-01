// Native wrappers only expose these methods to the packaged reader.
const waiting = new Map();
window.iWonderReceive = (id, status, text) => {
  const entry = waiting.get(id);
  if (!entry) return;
  waiting.delete(id);
  if (!status) entry.reject(Error(text || "设备操作失败"));
  else entry.resolve({ status, text });
};
export const native =
  !!window.IWAndroid || !!window.webkit?.messageHandlers?.iw;
function send(method, payload, signal) {
  const id = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const cancel = () => {
      waiting.delete(id);
      reject(Error("已取消"));
    };
    if (signal?.aborted) return cancel();
    signal?.addEventListener("abort", cancel, { once: true });
    waiting.set(id, { resolve, reject });
    const value = { method, id, ...payload };
    if (window.IWAndroid) window.IWAndroid.post(JSON.stringify(value));
    else window.webkit.messageHandlers.iw.postMessage(value);
  });
}
export function appearance({ dark, automatic }) {
  const color = dark ? "#1e1e1e" : "#ffffff";
  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.name = "theme-color";
    document.head.append(meta);
  }
  meta.content = color;
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
  if (native) return send("appearance", { dark, automatic });
}
export function pronounce(text) {
  return send("speak", { text });
}
export async function transport(url, options = {}) {
  if (!native) return fetch(url, options);
  const r = await send(
    "fetch",
    {
      url,
      body: options.body || "",
      verb: options.method || "GET",
      headers: options.headers || {},
    },
    options.signal,
  );
  return new Response(r.text, { status: r.status });
}
export async function download(name, text) {
  if (native) {
    await send("export", { name, text });
    return true;
  }
  const file = new File([text], name, { type: "text/plain;charset=utf-8" });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (e) {
      if (e.name === "AbortError") return false;
    }
  }
  const url = URL.createObjectURL(file),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return true;
}
export async function external(url) {
  const target = new URL(url);
  if (
    !["https:", "http:"].includes(target.protocol) ||
    target.username ||
    target.password
  )
    throw Error("无效的来源网址");
  if (native) await send("open", { url: target.href });
  else window.open(target.href, "_blank", "noopener,noreferrer");
}
export function pickFile() {
  return new Promise((resolve) => {
    const el = document.createElement("input");
    el.type = "file";
    el.accept = ".md,.json,text/markdown,application/json,text/plain";
    el.onchange = () => resolve(el.files?.[0]);
    el.oncancel = () => resolve(null);
    el.click();
  });
}
