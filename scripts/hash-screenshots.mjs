#!/usr/bin/env node
/**
 * 生成截图证据清单：文件名、字节数、像素尺寸、sha256。
 * 运行：node scripts/hash-screenshots.mjs
 * 输出：控制台表格 + docs/evidence/screenshots-sha256.txt
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIR = path.join(ROOT, "docs", "evidence", "screenshots");
const OUT = path.join(ROOT, "docs", "evidence", "screenshots-sha256.txt");

function pngSize(buf) {
  if (buf.length < 24 || buf.toString("ascii", 1, 4) !== "PNG") return { width: 0, height: 0 };
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

const rows = fs
  .readdirSync(DIR)
  .filter((name) => name.toLowerCase().endsWith(".png"))
  .sort((a, b) => a.localeCompare(b, "en"))
  .map((name) => {
    const buf = fs.readFileSync(path.join(DIR, name));
    const size = pngSize(buf);
    const sha = crypto.createHash("sha256").update(buf).digest("hex");
    return { name, bytes: buf.length, width: size.width, height: size.height, sha };
  });

const lines = ["# 截图证据清单（自动生成，勿手改）", "# file\tbytes\twidth x height\tsha256"];
for (const r of rows) {
  lines.push(r.name + "\t" + r.bytes + "\t" + r.width + "x" + r.height + "\t" + r.sha);
  console.log(r.name.padEnd(30) + String(r.bytes).padStart(9) + " B  " + (r.width + "x" + r.height).padEnd(11) + " " + r.sha.slice(0, 16));
}
const total = rows.reduce((n, r) => n + r.bytes, 0);
lines.push("# total " + rows.length + " files " + total + " bytes");
fs.writeFileSync(OUT, lines.join("\n") + "\n", "utf8");
console.log("");
console.log("SUMMARY screenshots=" + rows.length + " bytes=" + total);
console.log("written " + path.relative(ROOT, OUT));
