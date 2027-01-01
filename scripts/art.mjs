import sharp from "sharp";
let seed = 1325;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const { sin, cos, PI, exp, hypot, atan2, floor } = Math;
function noise(n) {
  return (sin(n * 45.324 + 12.41) * 34328.37) % 1;
}
const width = 1800,
  height = 1060;
const raw = Buffer.alloc(width * height * 3);
for (let j = 0; j < height; j++)
  for (let i = 0; i < width; i++) {
    const u = (i - width * 0.547) / height,
      v = (j - height * 0.51) / height;
    const x = u * 0.956 - v * 0.294,
      y = v * 0.956 + u * 0.294,
      r = hypot(x, y),
      a = atan2(y, x);
    const z = y < 0 ? 1 : 0.53;
    const disk = hypot(x, y * 4);
    const d = Math.abs(y) - 0.218 * z * exp(-((x / 0.231) ** 2) * 1.9);
    const w = 0.008 + Math.abs(x) ** 1.65 * 0.2;
    const field = exp(-Math.abs(d) / w);
    const g = exp(-Math.abs(r - 0.203) / 0.026);
    const inner = r < 0.195 ? exp((r - 0.195) * 150) : 1;
    const f =
      0.7 +
      0.12 * sin(810 * d + 9 * sin(x * 5) + 6 * sin(42 * d)) +
      0.13 * noise(floor(d * 900)) +
      0.13 * sin(d * 2340 + x * 9);
    const streak =
      field *
      (1.3 - x) *
      f *
      (1.5 + sin(80 * disk) * 0.13) *
      exp(-Math.abs(x) * 1.6);
    const b =
      (g * 0.68 +
        2.4 * exp(-Math.abs(r - 0.203) * 1050) +
        streak +
        exp(-r * 4) * 0.44) *
      inner;
    const star = random() > 0.998 ? random() * 180 : 0;
    const tone = exp(-hypot(u - 0.45, v + 0.32) * 3);
    const grain = (random() - 0.5) * 18 + star;
    const colors = [
      12 + 18 * tone + 410 * b,
      21 + 39 * tone + 165 * b ** 1.27,
      38 + 59 * tone + 64 * b ** 1.6,
    ];
    colors.forEach(
      (c, k) =>
        (raw[(j * width + i) * 3 + k] = Math.max(
          0,
          Math.min(255, c * (0.23 + 0.77 * inner) + grain),
        )),
    );
  }
await sharp(raw, { raw: { width, height, channels: 3 } })
  .webp({ quality: 92 })
  .toFile("public/m87.webp");
const times = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join("");
const dot = (x, y, r, c) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
const svg = (w, h, s) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${s}</svg>`;
const paper = async (name, bg, body) => {
  const bytes = await sharp(
    Buffer.from(
      svg(800, 520, `<rect width="800" height="520" fill="${bg}"/>` + body),
    ),
  )
    .removeAlpha()
    .raw()
    .toBuffer();
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (random() - 0.5) * 34;
    for (let j = 0; j < 3; j++)
      bytes[i + j] = Math.max(0, Math.min(255, bytes[i + j] + n));
  }
  await sharp(bytes, { raw: { width: 800, height: 520, channels: 3 } })
    .webp({ quality: 90 })
    .toFile("public/" + name + ".webp");
};
await paper(
  "rates",
  "#ebd9b9",
  dot(552, 181, 116, "#e76944") +
    `<g transform="translate(-30 114) rotate(-11 300 300)"><path d="M-50 145L355 0 810 145V190H-50Z" fill="#133e40"/><path d="M45 133L355 24 698 133Z" fill="#517772"/><path d="M0 164H810" stroke="#baccaf" stroke-width="9"/>` +
    times(
      7,
      (i) =>
        `<g transform="translate(${i * 118} 190)"><path fill="#173a40" d="M0 0H106L90 25V400H16V25Z"/><path fill="#709488" d="M0 0H61L46 25V400H16V25Z"/><path d="M27 34V390M42 34V390" stroke="#e1d8af" stroke-width="5"/></g>`,
    ) +
    "</g>",
);
await paper(
  "bell",
  "#182855",
  times(380, () =>
    dot(random() * 800, random() * 520, random() * 1.8, "#b4d6ff"),
  ) +
    times(
      48,
      (i) =>
        `<path d="M-80 ${i * 7 + 50} C 110 ${i * 18 - 160} 166 ${-283 + i * 9} 400 260 S 674 ${690 - i * 18} 880 ${430 - i * 7}" fill="none" stroke="${i % 2 ? "#8aabe9" : "#e2b1ff"}" stroke-width="1.35"/>`,
    ) +
    dot(215, 141, 58, "#ffc385") +
    dot(585, 379, 58, "#88dcfa") +
    times(
      12,
      (i) =>
        `<ellipse cx="400" cy="260" rx="${230 + i * 12}" ry="${50 + i * 8}" stroke="#fae9cd" transform="rotate(33 400 260)" fill="none"/>`,
    ),
);
await paper(
  "protein",
  "#dae4d3",
  times(320, (i) => {
    const t = (i / 320) * PI * 4,
      x = 390 + 212 * sin(t) + 88 * sin(3 * t),
      y = 252 + 141 * cos(1.5 * t) + 77 * cos(4 * t);
    return (
      dot(
        x,
        y,
        25 + 12 * sin(4 * t),
        ["#095a60", "#e05e38", "#ecac48", "#3f8078"][floor(i / 80)],
      ) + dot(x - 9, y - 11, 7, "#fff4c9")
    );
  }),
);
await paper(
  "ligo",
  "#381e42",
  times(470, () =>
    dot(random() * 800, random() * 520, random() * 1.7, "#ffffdf"),
  ) +
    times(
      52,
      (i) =>
        `<ellipse rx="${i * 12 + 47}" ry="${i * 6 + 18}" cx="410" cy="270" stroke="${i % 2 ? "#ef9168" : "#986bb2"}" stroke-width="2" fill="none" transform="rotate(${i * 0.4 - 33} 410 270)"/>`,
    ) +
    dot(299, 318, 98, "#ffa563") +
    dot(299, 318, 91, "#101422") +
    dot(534, 198, 63, "#f5bda8") +
    dot(534, 198, 58, "#101422"),
);
await paper(
  "generic",
  "#d2e3e1",
  times(
    15,
    (i) =>
      `<path d="M0 ${240 + i * 24} Q220 ${i * 60} 400 ${290 + i * 14} T900 ${230 + i * 22} V550H0Z" fill="${i % 2 ? "#163f52" : "#799fa3"}"/>`,
  ) + dot(600, 126, 69, "#ea774f"),
);
await import("./identity.mjs");
