// Makes a teal duotone of every guest's photo, like the illustrated portraits
// of an editorial podcast: deep teal shadows, pale teal-white highlights.
//
//   node tools/duotone.mjs
//
// Reads the `photo:` of each src/content/interviews/*.mdx and writes
// src/assets/duotone/<same file name>.jpg. Originals are left untouched;
// the cards use the duotone when it exists. Run it again after adding a guest.
import { readdirSync, readFileSync, mkdirSync } from "node:fs";
import { basename, extname, join } from "node:path";
import sharp from "sharp";

const root = new URL("..", import.meta.url).pathname;
const contentDir = join(root, "src/content/interviews");
const outDir = join(root, "src/assets/duotone");
mkdirSync(outDir, { recursive: true });

// Gradient map, from black to white in the source: a muted, greyish teal
// (not too blue), with shadows kept light enough to read dark photos
const stops = [
  [0.0, [36, 62, 70]], // #243e46 slate teal
  [0.3, [72, 104, 112]], // #486870
  [0.65, [150, 174, 179]], // #96aeb3
  [1.0, [247, 249, 248]], // #f7f9f8 near white
];

const lut = Array.from({ length: 256 }, (_, v) => {
  // A gentle S-curve so faces keep their contrast
  // Lift the shadows and midtones (gamma) so dark photos stay readable
  const x = Math.pow(v / 255, 0.78);
  const t = x < 0.5 ? 2 * x * x : 1 - 2 * (1 - x) * (1 - x);
  const mixed = 0.6 * t + 0.4 * x;
  const i = stops.findIndex(([at]) => at >= mixed);
  const [a, ca] = stops[Math.max(0, i - 1)];
  const [b, cb] = stops[Math.max(0, i)];
  const k = b === a ? 0 : (mixed - a) / (b - a);
  return ca.map((c, n) => Math.round(c + (cb[n] - c) * k));
});

const photos = readdirSync(contentDir)
  .filter((f) => f.endsWith(".mdx"))
  .map((f) => readFileSync(join(contentDir, f), "utf8").match(/^photo:\s*(\S+)/m)?.[1])
  .filter(Boolean);

// Where each guest's head is, read off the photos by eye: its centre (x across
// the width, y down the height) and its height (top of the hair to the chin),
// all as fractions of the photo. Add a line here for every new guest.
const heads = {
  "assets/alex.jpeg": { x: 0.55, y: 0.45, h: 0.8 },
  "assets/andrea.png": { x: 0.48, y: 0.39, h: 0.58 },
  "assets/bertrand.jpeg": { x: 0.53, y: 0.43, h: 0.85 },
  "assets/cedric2.jpg": { x: 0.42, y: 0.42, h: 0.75 },
  "assets/cornelia.png": { x: 0.66, y: 0.42, h: 0.75 },
  "assets/damien_clochard.jpg": { x: 0.4, y: 0.34, h: 0.57 },
  "assets/ege.jpeg": { x: 0.58, y: 0.35, h: 0.55 },
  "assets/elisa.jpg": { x: 0.3, y: 0.25, h: 0.42 },
  "assets/flora.png": { x: 0.46, y: 0.3, h: 0.5 },
  "assets/franck.jpeg": { x: 0.56, y: 0.27, h: 0.47 },
  "assets/matt.png": { x: 0.52, y: 0.35, h: 0.62 },
  "assets/mikael.jpg": { x: 0.5, y: 0.39, h: 0.68 },
  "assets/sami.jpeg": { x: 0.5, y: 0.39, h: 0.55 },
  "assets/winit.jpg": { x: 0.52, y: 0.33, h: 0.17 },
  "assets/yvess.jpeg": { x: 0.5, y: 0.43, h: 0.8 },
};

for (const photo of photos) {
  const input = join(root, "src", photo);
  const meta = await sharp(input).metadata();
  const head = heads[photo] ?? { x: 0.5, y: 0.4, h: 0.6 };
  if (!heads[photo]) console.warn(`No head position for ${photo}: add one to "heads" in tools/duotone.mjs`);
  // A square 1.6 times the head's height, between half the photo (so it stays
  // sharp) and 92% of it (so there is room to move it and centre the head);
  // the head centred across and a little above the middle
  const short = Math.min(meta.width, meta.height);
  const side = Math.round(Math.min(short * 0.92, Math.max(short * 0.5, head.h * meta.height * 1.6)));
  const left = Math.round(Math.min(Math.max(head.x * meta.width - side / 2, 0), meta.width - side));
  const top = Math.round(Math.min(Math.max(head.y * meta.height - side * 0.45, 0), meta.height - side));
  const { data, info } = await sharp(input).extract({ left, top, width: side, height: side }).grayscale().normalise({ lower: 1, upper: 99 }).raw().toBuffer({ resolveWithObject: true });
  const rgb = Buffer.alloc(info.width * info.height * 3);
  for (let p = 0; p < info.width * info.height; p++) {
    const [r, g, b] = lut[data[p * info.channels]];
    rgb[p * 3] = r;
    rgb[p * 3 + 1] = g;
    rgb[p * 3 + 2] = b;
  }
  const out = join(outDir, `${basename(photo, extname(photo))}.jpg`);
  await sharp(rgb, { raw: { width: info.width, height: info.height, channels: 3 } }).jpeg({ quality: 92 }).toFile(out);
  console.log(`${photo} -> src/assets/duotone/${basename(out)}`);
}
