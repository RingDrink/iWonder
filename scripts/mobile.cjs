const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto");
const root = "release/mobile";
const write = (p, v) => fs.writeFileSync(path.join(root, p), v);
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
for (const n of [192, 512])
  fs.copyFileSync(
    "mobile/web/mark-" + n + ".png",
    root + "/mark-" + n + ".png",
  );
const manifest = {
  name: "iWonder",
  short_name: "iWonder",
  lang: "zh-CN",
  display: "standalone",
  background_color: "#ffffff",
  theme_color: "#fafafa",
  start_url: "./index.html",
  scope: "./",
  icons: [192, 512].map((n) => ({
    src: "./mark-" + n + ".png",
    sizes: n + "x" + n,
    type: "image/png",
  })),
  share_target: {
    action: "./index.html",
    method: "GET",
    params: { title: "title", text: "share", url: "url" },
  },
};
write("manifest.webmanifest", JSON.stringify(manifest, null, 2));
const html = read("index.html"),
  code = read(html.match(/src="\.\/(assets\/[^"]+\.js)"/)[1])
    .replace(/<\/script/gi, "<\\/script")
    .replace(/\r\n/g, "\n");
const hash = crypto.createHash("sha256").update(code).digest("base64");
const ios = html
  .replace(/<link rel="manifest"[^>]*>/, "")
  .replaceAll(" crossorigin", "")
  .replace(/<script type="module"[^>]*><\/script>/, "")
  .replace("script-src 'self'", "script-src 'sha256-" + hash + "'")
  .replace("</body>", () => "<script>" + code + "</script></body>");
fs.mkdirSync("artifacts", { recursive: true });
fs.writeFileSync("artifacts/iOS-index.html", ios);
const files = fs
  .readdirSync(root, { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && !["sw.js", "icon.ico"].includes(f.name))
  .map(
    (f) =>
      "./" +
      path
        .relative(root, path.join(f.parentPath, f.name))
        .replaceAll("\\", "/"),
  );
const key =
  "iwonder-" +
  crypto
    .createHash("sha256")
    .update(html + JSON.stringify(manifest))
    .digest("hex")
    .slice(0, 14);
write(
  "sw.js",
  [
    "const key=" + JSON.stringify(key) + ",assets=" + JSON.stringify(files),
    "self.addEventListener('install',e=>e.waitUntil(caches.open(key).then(c=>c.addAll(assets)).then(()=>self.skipWaiting())))",
    "self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('iwonder-')&&k!==key).map(k=>caches.delete(k)))).then(()=>self.clients.claim())))",
    "self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==self.location.origin)return;e.respondWith(caches.open(key).then(c=>c.match(e.request.mode==='navigate'?'./index.html':e.request)).then(r=>r||fetch(e.request)))})",
  ].join(";\n"),
);
console.log("Offline mobile shell:", files.length, "assets", key);
