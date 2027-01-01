import sharp from "sharp";
import pngToIco from "png-to-ico";
import { writeFileSync } from "node:fs";
const brand = (size, rounded = true) =>
  Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
      size +
      '" height="' +
      size +
      '" viewBox="0 0 256 256"><rect width="256" height="256" rx="' +
      (rounded ? 57 : 0) +
      '" fill="#181818"/>' +
      Array.from(
        { length: 12 },
        (_, i) =>
          '<path d="M128 43V213" transform="rotate(' +
          i * 15 +
          ' 128 128)" stroke="#fafafa" stroke-width="7.6" stroke-linecap="round"/>',
      ).join("") +
      '<circle fill="#181818" cx="128" cy="128" r="40"/><circle fill="#fff" cx="128" cy="128" r="16"/></svg>',
  );
await sharp(brand(256)).png().toFile("public/icon.png");
await sharp(brand(256)).png().toFile("mobile/android/res/drawable/iwonder.png");
writeFileSync("public/icon.ico", await pngToIco("public/icon.png"));
for (const n of [192, 512])
  await sharp(brand(n))
    .png()
    .toFile("mobile/web/mark-" + n + ".png");
const ios = "mobile/ios/Assets.xcassets";
await sharp(brand(1024, false))
  .removeAlpha()
  .png()
  .toFile(ios + "/AppIcon.appiconset/AppIcon.png");
const info = { author: "xcode", version: 1 };
writeFileSync(ios + "/Contents.json", JSON.stringify({ info }, null, 2));
writeFileSync(
  ios + "/AppIcon.appiconset/Contents.json",
  JSON.stringify(
    {
      images: [
        {
          filename: "AppIcon.png",
          idiom: "universal",
          platform: "ios",
          size: "1024x1024",
        },
      ],
      info,
    },
    null,
    2,
  ),
);

function iconChunk(code, payload) {
  const head = Buffer.alloc(8);
  head.write(code, 0, "ascii");
  head.writeUInt32BE(payload.length + 8, 4);
  return Buffer.concat([head, payload]);
}
const variants = [];
for (const [code, size] of Object.entries({
  icp4: 16,
  icp5: 32,
  icp6: 64,
  ic07: 128,
  ic08: 256,
  ic09: 512,
  ic10: 1024,
  ic11: 32,
  ic12: 64,
  ic13: 256,
  ic14: 512,
})) {
  const margin = Math.round(size * 0.095);
  const image = await sharp(brand(size - 2 * margin))
    .extend({
      left: margin,
      right: margin,
      top: margin,
      bottom: margin,
      background: "#00000000",
    })
    .png()
    .toBuffer();
  variants.push(iconChunk(code, image));
}
writeFileSync("desktop/icon.icns", iconChunk("icns", Buffer.concat(variants)));
