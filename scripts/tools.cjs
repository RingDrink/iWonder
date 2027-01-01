const esbuild = require("esbuild");
const fs = require("node:fs"),
  path = require("node:path");
const notices = new Map();
function add(file) {
  const matched = file
    .replaceAll("\\", "/")
    .match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//);
  if (!matched || notices.has(matched[1])) return;
  const dir = matched[1],
    pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
  const name = fs
    .readdirSync(dir)
    .find(
      (name) =>
        /^licen[sc]e(\.|$)/i.test(name) &&
        fs.statSync(path.join(dir, name)).isFile(),
    );
  notices.set(
    dir,
    [pkg.name, pkg.version, pkg.license].join(" ") +
      "\n" +
      (name
        ? fs.readFileSync(path.join(dir, name), "utf8")
        : JSON.stringify({ author: pkg.author, repository: pkg.repository })),
  );
}
for (const [entry, name] of [
  ["mcp", "iwonder-mcp"],
  ["client", "iwonder-cli"],
]) {
  const result = esbuild.buildSync({
    entryPoints: ["scripts/" + entry + ".cjs"],
    bundle: true,
    write: true,
    platform: "node",
    format: "cjs",
    target: "node22",
    metafile: true,
    legalComments: "inline",
    outfile: "release/agent/" + name + ".cjs",
  });
  Object.keys(result.metafile.inputs).forEach(add);
}
fs.writeFileSync(
  "release/agent/THIRD-PARTY.txt",
  [...notices.values()].join("\n\n"),
);
console.log("Standalone MCP + CLI", notices.size, "dependencies");
