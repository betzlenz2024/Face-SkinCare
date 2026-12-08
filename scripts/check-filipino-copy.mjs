#!/usr/bin/env node
// Sinusuri ang Filipino copy: natural/Taglish, hindi malalim na Tagalog.
// Ang mga salitang ito ay ipinagbabawal dahil hindi ito ginagamit sa totoong
// usapan. Tingnan ang docs/SETUP.md § "Filipino copy style".
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const BANNED = [
  "pagsusuri", "ulat", "pagkuha ng larawan", "kunan ng larawan", "kamera",
  "rutin", "pangangalaga", "katangian", "pagtataya", "katiyakan", "tindi",
  "subukan muli", "pakisubukan", "nagkaroon ng problema", "iyong", "aking",
  "katulong na ai", "napapanahong", "makipag-ugnayan", "paumanhin", "nakabuo",
  "diyagnosis", "balido", "mungkahi", "pagkapribado", "kaolang", "katuyuan",
  "butas ng balat", "alalahanin", "karanasan",
  // Nadagdag matapos mahuli sa t() wrapper ng auth screens.
  "lihim", "wastong", "wasto", "maligayang", "ipagpatuloy", "paglalakbay",
  "tiyakin", "tiyaking", "magagamit", "subukang muli", "adres",
  "hustong gulang", "pag-verify", "masuri", "inilagay", "hihigit",
  "salungguhit", "kahilingan", "bababa sa", "pagpapatuloy",
];

const ROOT = path.join(process.cwd(), "src");
const found = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p);
    else if (/\.tsx?$/.test(entry.name)) check(p);
  }
}

function check(file) {
  const src = fs.readFileSync(file, "utf8");
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.ESNext, true, ts.ScriptKind.TSX);
  const report = (node) => {
    if (!node || !(ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))) return;
    const low = node.text.toLowerCase();
    const hit = BANNED.filter((w) => low.includes(w));
    if (!hit.length) return;
    const { line } = sf.getLineAndCharacterOfPosition(node.getStart());
    found.push({ file: path.relative(process.cwd(), file), line: line + 1, words: hit, text: node.text });
  };
  const visit = (node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "localized") {
      report(node.arguments[2]);
    }
    if (ts.isPropertyAssignment(node) && ts.isIdentifier(node.name) && node.name.text === "fil") {
      report(node.initializer);
    }
    // t("English", "Filipino") — parehong wrapper, madaling makalimutan.
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "t" &&
      node.arguments.length === 2
    ) {
      report(node.arguments[1]);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
}

walk(ROOT);

if (found.length) {
  console.error(`❌ ${found.length} Filipino string na may malalim na salita:\n`);
  for (const f of found) {
    console.error(`  ${f.file}:${f.line}  [${f.words.join(", ")}]`);
    console.error(`    ${f.text}`);
  }
  console.error("\nGamitin ang natural/Taglish na salita. Tingnan ang docs/SETUP.md.");
  process.exit(1);
}

console.log("✅ OK — natural ang Filipino copy.");
