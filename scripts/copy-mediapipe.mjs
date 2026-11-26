// Copies the MediaPipe WASM runtime into public/ so the app never needs a CDN.
import { cpSync, mkdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "node_modules/@mediapipe/tasks-vision/wasm");
const dest = join(root, "public/mediapipe");
if (!existsSync(src)) {
  console.error("@mediapipe/tasks-vision is not installed — run npm install");
  process.exit(1);
}
mkdirSync(dest, { recursive: true });
cpSync(src, dest, { recursive: true });
console.log("MediaPipe WASM copied to public/mediapipe");
