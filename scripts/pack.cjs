const fs = require("node:fs");
const path = require("node:path");
const pkg = require("../package.json");
async function build() {
  const { packager } = await import("@electron/packager");
  const staging = path.resolve("artifacts", "stage-" + Date.now());
  fs.mkdirSync(staging, { recursive: true });
  for (const file of [
    "desktop",
    "dist",
    "node_modules/zod",
    "node_modules/yaml",
    "node_modules/he",
    "node_modules/parse5",
    "node_modules/entities",
    "node_modules/saxes",
    "node_modules/xmlchars",
  ]) {
    fs.cpSync(path.resolve(file), path.join(staging, file), {
      recursive: true,
    });
  }
  fs.writeFileSync(
    path.join(staging, "package.json"),
    JSON.stringify({
      name: "iwonder",
      productName: "iWonder",
      version: pkg.version,
      main: pkg.main,
      description: pkg.description,
    }),
  );
  const platform = process.platform;
  const arch = process.env.IW_ARCH || process.arch;
  const output = await packager({
    dir: staging,
    out: path.resolve("release"),
    name: "iWonder",
    appBundleId: "app.iwonder.reader",
    platform,
    arch,
    overwrite: true,
    extraResource: [path.resolve("release/agent")],
    prune: false,
    asar: true,
    electronVersion: require("electron/package.json").version,
    icon:
      platform === "win32"
        ? path.resolve("public/icon.ico")
        : platform === "darwin"
          ? path.resolve("desktop/icon.icns")
          : undefined,
    win32metadata: {
      ProductName: "iWonder",
      FileDescription: "iWonder Reader",
    },
  });
  console.log(output);
}
build().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
