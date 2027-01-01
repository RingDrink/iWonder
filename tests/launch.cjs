const { _electron: electron } = require("playwright");
const fs = require("node:fs");
const path = require("node:path");
async function launch(dir, executablePath) {
  const profile =
    dir ||
    fs.mkdtempSync(
      require("node:os").tmpdir() + "\\iw-".replace("\\", path.sep),
    );
  const args = [...(executablePath ? [] : ["."]), "--iw-test=" + profile];
  const app = await electron.launch({ args, executablePath, timeout: 15000 });
  const page = await app.firstWindow({ timeout: 12000 });
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  page.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 250));
  });
  await page.waitForLoadState("domcontentloaded");
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "light" });
  const resize = async (width, height) => {
    await app.evaluate(
      ({ BrowserWindow }, size) =>
        BrowserWindow.getAllWindows()[0].setContentSize(...size),
      [width, height],
    );
    await page.waitForTimeout(300);
  };
  const shot = async (name) => {
    fs.mkdirSync("artifacts", { recursive: true });
    await page.waitForTimeout(300);
    const raw = await app.evaluate(async ({ BrowserWindow }) =>
      (await BrowserWindow.getAllWindows()[0].webContents.capturePage())
        .toPNG()
        .toString("base64"),
    );
    fs.writeFileSync("artifacts/" + name + ".png", Buffer.from(raw, "base64"));
  };
  return { app, page, resize, shot, errors, profile };
}
module.exports = { launch };
if (require.main === module)
  launch()
    .then(async ({ app, page, resize, shot }) => {
      try {
        await resize(1330, 900);
        console.log((await page.locator("body").innerText()).slice(0, 160));
        await shot("initial");
      } finally {
        await app.close();
      }
    })
    .catch((e) => {
      console.error(e);
      process.exitCode = 1;
    });
