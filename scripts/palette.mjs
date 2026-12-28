import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import vm from "node:vm";
const { inks } = vm.runInNewContext(
  readFileSync("core.js", "utf8") + "\nVimPDF",
);
const rows = [
  ["Light", "#e9ebed", "#ffffff", "#162029"],
  ["Dark", "#1c2026", "#ffffff", "#162029"],
  ["Night", "#090b0f", "#000000", "#dedede"],
  ["Terminal Reader", "#000000", "#000000", "#00ff00"],
  ["Pro Hacker Electric", "#000000", "#000000", inks["Hacker green"]],
];
let svg =
  '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="366" viewBox="0 0 1000 366"><title>Vim PDF Reader color guide</title><rect width="1000" height="366" fill="#10181c" rx="16"/><g font-family="DejaVu Sans, sans-serif">';
const text = (x, y, s, size, color) =>
  '<text x="' +
  x +
  '" y="' +
  y +
  '" font-size="' +
  size +
  '" fill="' +
  color +
  '">' +
  s +
  "</text>";
const rect = (x, y, w, h, r, c) =>
  '<rect x="' +
  x +
  '" y="' +
  y +
  '" width="' +
  w +
  '" height="' +
  h +
  '" rx="' +
  r +
  '" fill="' +
  c +
  '"/>';
svg += text(25, 36, "Reading modes", 20, "#f2f7f8");
svg += text(
  532,
  35,
  "Device follows your system’s light or dark setting.",
  16,
  "#b0c5cb",
);
rows.forEach(([label, bg, paper, ink], i) => {
  const x = 24 + i * 193;
  svg += rect(x, 52, 178, 94, 9, bg) + rect(x + 12, 63, 154, 72, 4, paper);
  svg += text(x + 22, 111, "Aa", 43, ink);
  const accent = i === 4 ? "#00E5FF" : ink;
  svg +=
    rect(x + 92, 80, 60, 5, 2, accent) +
    rect(x + 92, 94, 49, 5, 2, ink) +
    rect(x + 92, 108, 54, 5, 2, i === 4 ? "#FF2BEB" : ink);
  svg += text(x, 171, label, 16, "#ecf2f4");
});
svg += text(25, 217, "Electric ink", 20, "#f2f7f8");
Object.entries(inks).forEach(([label, ink], i) => {
  const x = 24 + (i % 5) * 193,
    y = 235 + Math.floor(i / 5) * 39;
  svg +=
    rect(x, y, 22, 22, 5, ink) + text(x + 33, y + 17, label, 16, "#dde9e9");
});
mkdirSync("docs", { recursive: true });
writeFileSync("docs/colors.svg", svg + "</g></svg>\n");
