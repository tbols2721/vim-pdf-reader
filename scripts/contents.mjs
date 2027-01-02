import { readdirSync as list } from "node:fs";
export const names = [
  "manifest.json",
  "practice.pdf",
  "assets.mjs",
  "background.js",
  "core.js",
  "drive.mjs",
  "drive-drop.js",
  "google.css",
  "google.js",
  "links.js",
  "reader.css",
  "reader.html",
  "changelog.json",
  "whats-new.html",
  "whats-new.css",
  "reader.mjs",
  "navigation.mjs",
  "search.mjs",
  "routes.js",
  "LICENSE",
  "NOTICE.md",
];
for (const dir of ["icons", "vendor"])
  for (const name of list(dir)) {
    if (
      !/^(?:\d+\.png|LICENSE[-_A-Z0-9]+|pdf(?:\.worker)?\.min\.mjs|index\.json|(?:cMapUrl|standardFontDataUrl|wasmUrl)\.bin)$/.test(
        name,
      )
    )
      throw Error("Review unexpected asset " + name);
    names.push(dir + "/" + name);
  }
names.sort();
