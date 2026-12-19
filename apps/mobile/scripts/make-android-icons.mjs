// Replaces Capacitor's default Android launcher icons and splash screens with the Sulezeen brand.
// Run after `cap add android`, or whenever public/icon.svg changes:  node scripts/make-android-icons.mjs
import { readFile, writeFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import sharp from "sharp";

const here = path.dirname(fileURLToPath(import.meta.url));
const res = path.join(here, "..", "android", "app", "src", "main", "res");
const BG = "#0f5c3a";
const mark = (scale) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><g transform="translate(256 256) scale(${scale}) translate(-256 -262)" fill="#ffffff"><path d="M256 292C256 214 204 164 132 160C132 238 184 290 256 292Z"/><path d="M256 248C256 170 312 118 384 112C384 192 330 246 256 248Z"/><g fill="none" stroke="#ffffff" stroke-width="26" stroke-linecap="round" stroke-linejoin="round"><path d="M256 410V270"/><path d="M150 410H362"/></g></g></svg>`;
const render = (svg, size) => sharp(Buffer.from(svg), { density: 384 }).resize(size, size).png();

// density -> [legacy launcher px, adaptive layer px (108dp)]
const densities = { mdpi: [48, 108], hdpi: [72, 162], xhdpi: [96, 216], xxhdpi: [144, 324], xxxhdpi: [192, 432] };
const square = await readFile(path.join(here, "..", "public", "icon.svg"), "utf8");
for (const [d, [legacy, layer]] of Object.entries(densities)) {
  const dir = path.join(res, `mipmap-${d}`);
  await render(square, legacy).toFile(path.join(dir, "ic_launcher.png"));
  const round = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${legacy}" height="${legacy}"><circle cx="${legacy / 2}" cy="${legacy / 2}" r="${legacy / 2}"/></svg>`);
  await sharp(await render(square, legacy).toBuffer()).composite([{ input: round, blend: "dest-in" }]).png().toFile(path.join(dir, "ic_launcher_round.png"));
  // adaptive foreground: transparent layer, mark kept inside the 66% safe zone
  await render(mark(0.62), layer).toFile(path.join(dir, "ic_launcher_foreground.png"));
}
await writeFile(path.join(res, "values", "ic_launcher_background.xml"), `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${BG}</color>\n</resources>\n`);

// splash screens: keep each file's existing dimensions, dark background, centred mark
for (const dir of (await readdir(res)).filter((n) => n.startsWith("drawable"))) {
  const file = path.join(res, dir, "splash.png");
  let meta;
  try { meta = await sharp(file).metadata(); } catch { continue; }
  const logo = await render(mark(1), Math.round(Math.min(meta.width, meta.height) * 0.3)).toBuffer();
  await sharp({ create: { width: meta.width, height: meta.height, channels: 3, background: BG } }).composite([{ input: logo, gravity: "centre" }]).png().toFile(file + ".tmp");
  await sharp(file + ".tmp").toFile(file); // sharp can't overwrite its own input in one step
  await (await import("node:fs/promises")).rm(file + ".tmp");
}
console.log("android icons and splash screens written");
