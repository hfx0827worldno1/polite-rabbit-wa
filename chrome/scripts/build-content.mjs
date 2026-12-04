import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const importRe = /^[ \t]*import\s+(?:[\s\S]*?\s+from\s+)?["']([^"']+)["'];?[ \t]*$/gm;

function stripExports(source) {
  return source
    .replace(/^[ \t]*export\s*\{[^}]*\}\s*;?[ \t]*$/gm, "")
    .replace(/^[ \t]*export\s+(async\s+function|function|class|const|let|var)\s+/gm, "$1 ");
}

export function bundleContent(entry = path.join(root, "src/content-entry.js")) {
  const order = [];
  const seen = new Set();

  function visit(file) {
    const abs = path.resolve(file);
    if (seen.has(abs)) return;
    seen.add(abs);
    let source = fs.readFileSync(abs, "utf8");
    const deps = [];
    source = source.replace(importRe, (_full, spec) => {
      if (!spec.startsWith(".")) throw new Error(`内容脚本只允许相对引用：${spec}`);
      deps.push(path.resolve(path.dirname(abs), spec));
      return "";
    });
    for (const dep of deps) visit(dep);
    order.push(stripExports(source).trim());
  }

  visit(entry);
  const body = order.join("\n\n");
  if (/(^|\n)\s*(import|export)\b/.test(body)) {
    throw new Error("打包结果仍含 import 或 export");
  }
  return `/* 礼貌兔兔内容脚本。由 scripts/build-content.mjs 生成，请勿手改。 */\n(() => {\n"use strict";\n${body}\n})();\n`;
}

const invoked = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (invoked) {
  const output = path.join(root, "content.js");
  fs.writeFileSync(output, bundleContent());
}
