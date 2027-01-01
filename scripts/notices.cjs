const fs = require("node:fs"),
  path = require("node:path");
const root = path.resolve(__dirname, "..");
const data = [
  "ECDICT · MIT\nhttps://github.com/skywind3000/ECDICT\n" +
    fs.readFileSync(path.join(root, "public/ECDICT-LICENSE.txt"), "utf8"),
];
for (const [name, entry] of Object.entries(
  require("../package-lock.json").packages,
)) {
  if (!name || entry.dev) continue;
  const dir = path.join(root, name);
  if (!fs.existsSync(dir) && entry.optional) continue;
  const pkg = JSON.parse(
    fs.readFileSync(path.join(dir, "package.json"), "utf8"),
  );
  const file = fs
    .readdirSync(dir)
    .find(
      (f) => /^licen[sc]e/i.test(f) && fs.statSync(path.join(dir, f)).isFile(),
    );
  const text = file
    ? fs.readFileSync(path.join(dir, file), "utf8")
    : JSON.stringify({ author: pkg.author, repository: pkg.repository });
  data.push(pkg.name + " " + pkg.version + " | " + entry.license + "\n" + text);
}
const folder = path.resolve(root, process.argv[2] || "dist");
fs.writeFileSync(path.join(folder, "THIRD-PARTY.txt"), data.join("\n\n"));
