// 화면 스크립트 묶음 생성: js/*.js(로드 순서는 js/load-order.txt) → dist/app.min.js
// 각 파일은 IIFE라 이어 붙여도 전역 동작이 같다. 공백·문법만 줄이고 이름은 바꾸지 않는다(안전).
// 사용: node tools/build.js  (JS 수정 후 반드시 실행)
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const root = path.resolve(__dirname, "..");
let esbuild; try { esbuild = require("esbuild"); } catch (_) { esbuild = require(process.env.ESBUILD_PATH); }
const order = fs.readFileSync(path.join(root, "js", "load-order.txt"), "utf8").split(/\r?\n/).map((s) => s.trim()).filter((s) => s && !s.startsWith("#"));
let out = "/* 내포농기계 ERP 화면 스크립트 묶음 — 원본은 js/ 폴더, 생성: node tools/build.js */\n";
for (const f of order) {
  const src = fs.readFileSync(path.join(root, "js", f), "utf8");
  const r = esbuild.transformSync(src, { minifyWhitespace: true, minifySyntax: true, legalComments: "none", target: "es2020", charset: "utf8" });
  out += `/* ${f} */\n${r.code.trim()}\n;\n`;
}
fs.mkdirSync(path.join(root, "dist"), { recursive: true });
fs.writeFileSync(path.join(root, "dist", "app.min.js"), out);
const hash = crypto.createHash("sha1").update(out).digest("hex").slice(0, 10);
const idxPath = path.join(root, "index.html");
const idx = fs.readFileSync(idxPath, "utf8").replace(/dist\/app\.min\.js\?v=[\w-]+/, `dist/app.min.js?v=${hash}`);
fs.writeFileSync(idxPath, idx);
console.log("dist/app.min.js", (out.length / 1024).toFixed(0) + "KB", "v=" + hash);
