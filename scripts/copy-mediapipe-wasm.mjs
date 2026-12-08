#!/usr/bin/env node
/**
 * Kinokopya ang MediaPipe vision runtime mula node_modules papunta public/.
 *
 * Hindi ito isinasama sa git — 30 MB ang apat na file. Ligtas itong gawin sa
 * build time dahil kasama na ang mga file sa npm package na naka-pin sa
 * package.json, kaya tugma lagi ang JS at WASM na bersyon.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FROM = path.join(ROOT, "node_modules/@mediapipe/tasks-vision/wasm");
const TO = path.join(ROOT, "public/mediapipe/wasm");

if (!fs.existsSync(FROM)) {
  console.error(`Walang MediaPipe wasm sa ${FROM}. Patakbuhin muna ang npm install.`);
  process.exit(1);
}

fs.mkdirSync(TO, { recursive: true });

let copied = 0;
for (const name of fs.readdirSync(FROM)) {
  const source = path.join(FROM, name);
  if (!fs.statSync(source).isFile()) continue;
  fs.copyFileSync(source, path.join(TO, name));
  copied += 1;
}

console.log(`MediaPipe wasm: ${copied} file → public/mediapipe/wasm/`);
