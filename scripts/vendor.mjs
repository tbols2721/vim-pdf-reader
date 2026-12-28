// Refresh from a local, unpacked copy of the named npm distribution.
// The reader fetches only this directory. No downloads happen at runtime.
import {
  readFileSync as read,
  writeFileSync as write,
  copyFileSync as copy,
  mkdirSync,
  readdirSync,
} from "node:fs";
import { resolve } from "node:path";
const src = resolve(process.argv[2] || "../tools/package");
const version = "6.5.438";
if (JSON.parse(read(src + "/package.json")).version !== version)
  throw Error("Wrong PDF.js version");
mkdirSync("vendor", { recursive: true });
for (const f of ["pdf.min.mjs", "pdf.worker.min.mjs"])
  copy(src + "/legacy/build/" + f, "vendor/" + f);
copy(src + "/LICENSE", "vendor/LICENSE-PDFJS");
copy(src + "/cmaps/LICENSE", "vendor/LICENSE-CMAP");
const index = {};
for (const [folder, kind] of [
  ["cmaps", "cMapUrl"],
  ["standard_fonts", "standardFontDataUrl"],
  ["wasm", "wasmUrl"],
]) {
  const chunks = [];
  let length = 0;
  for (const name of readdirSync(src + "/" + folder).sort()) {
    if (/quickjs/i.test(name) || name.endsWith(".js")) continue;
    const file = src + "/" + folder + "/" + name;
    if (name.startsWith("LICENSE")) {
      if (folder !== "cmaps") copy(file, "vendor/" + name);
      continue;
    }
    if (!/\.(bcmap|ttf|pfb|wasm)$/.test(name)) throw Error(name);
    const bytes = read(file);
    index[kind + "/" + name] = [length, bytes.length];
    length += bytes.length;
    chunks.push(bytes);
  }
  write("vendor/" + kind + ".bin", Buffer.concat(chunks));
}
write("vendor/index.json", JSON.stringify(index, null, 2) + "\n");
