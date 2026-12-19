// Regenerates the PNG app icons and the install-page QR code from the SVG sources.
// Run with: pnpm --filter @urban-living/mobile icons
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import sharp from "sharp";
import QRCode from "qrcode";

const here = path.dirname(fileURLToPath(import.meta.url));
const pub = path.join(here, "..", "public");
const any = await readFile(path.join(pub, "icon.svg"));
const maskable = await readFile(path.join(here, "icon-maskable.svg"));

const png = (svg, size, file) => sharp(svg, { density: 384 }).resize(size, size).png().toFile(path.join(pub, file));
await Promise.all([
  png(any, 192, "icon-192.png"),
  png(any, 512, "icon-512.png"),
  png(maskable, 512, "icon-maskable-512.png"),
  png(maskable, 180, "apple-touch-icon.png"), // iOS rounds the corners itself, so it wants a full-bleed square
  png(any, 32, "favicon-32.png"),
]);

const qr = await QRCode.toString("https://m-sulezeen.zeenthecyber.online/install", { type: "svg", margin: 1, color: { dark: "#0f5c3a", light: "#ffffff" } });
await writeFile(path.join(pub, "install-qr.svg"), qr);
console.log("icons and QR written to public/");
