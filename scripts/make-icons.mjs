// Renders PWA icons from public/favicon.svg.
import sharp from "sharp";
import { readFileSync, mkdirSync } from "node:fs";

const svg = readFileSync("public/favicon.svg");
mkdirSync("public/icons", { recursive: true });
for (const size of [192, 512]) {
  await sharp(svg, { density: 1200 }).resize(size, size).png().toFile(`public/icons/icon-${size}.png`);
}
// Maskable: art inside the 80% safe zone on a solid background.
const inner = await sharp(svg, { density: 1200 }).resize(384, 384).png().toBuffer();
await sharp({ create: { width: 512, height: 512, channels: 4, background: "#07090d" } })
  .composite([{ input: inner, gravity: "center" }])
  .png()
  .toFile("public/icons/icon-maskable-512.png");
await sharp(svg, { density: 1200 }).resize(180, 180).flatten({ background: "#07090d" }).png().toFile("public/icons/apple-touch-icon.png");
console.log("icons written");
