const fs = require("node:fs");
const path = require("node:path");
const { randomUUID, createHash } = require("node:crypto");
const { initial } = require("./core.cjs");
function portable(folder, items) {
  const read = (file) => fs.readFileSync(path.join(folder, file));
  const html = read("index.html").toString();
  const js = read(html.match(/src="\.\/(assets\/[^"]+\.js)"/)[1]).toString();
  const css = read(html.match(/href="\.\/(assets\/[^"]+\.css)"/)[1]).toString();
  const assets = {};
  for (const file of fs
    .readdirSync(folder)
    .filter((f) => /\.webp$|^icon\.png$/.test(f))) {
    assets["./" + file] =
      "data:image/" +
      file.split(".").pop() +
      ";base64," +
      read(file).toString("base64");
  }
  const data = JSON.stringify({
    items,
    license: read("THIRD-PARTY.txt").toString("utf8"),
    library: initial,
    assets,
    id: randomUUID(),
  }).replaceAll("<", "\\u003c");
  const code = js.replace(/<\/script/gi, "<\\/script");
  const hash = createHash("sha256")
    .update(code.replaceAll("\r\n", "\n"))
    .digest("base64");
  return (
    '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:; font-src data:; script-src \'sha256-' +
    hash +
    "'; base-uri 'none'; form-action 'none'\"><title>iWonder · 离线阅读</title><style>" +
    css +
    '</style></head><body><div id="root"></div><script type="application/json" id="book">' +
    data +
    '</script><script type="module">' +
    code +
    "</script></body></html>"
  );
}
module.exports = { portable };
if (require.main === module) {
  fs.mkdirSync("release", { recursive: true });
  fs.writeFileSync(
    "release/iWonder.html",
    portable("dist", require("./seed.json").items),
  );
}
