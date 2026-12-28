import {
  readFileSync as read,
  writeFileSync as write,
  mkdirSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { zipSync, unzipSync } from "fflate";
import { strict as assert } from "node:assert";

import { names } from "./contents.mjs";
const version = JSON.parse(read("manifest.json")).version;
assert.equal(JSON.parse(read("package.json")).version, version);
const files = Object.fromEntries(names.map((name) => [name, read(name)]));
const zip = zipSync(files, { level: 9, mtime: new Date(2026, 0, 1, 0, 0, 0) });
const check = unzipSync(zip);
assert.deepEqual(Object.keys(check), Object.keys(files));
for (const name of names)
  assert.ok(Buffer.from(check[name]).equals(files[name]), name);
mkdirSync("downloads", { recursive: true });
const name = "vim-pdf-reader.zip";
write("downloads/" + name, zip);
const sum = createHash("sha256").update(zip).digest("hex");
write("downloads/" + name + ".sha256", sum + "  " + name + "\n");
console.log(
  "Vim PDF Reader",
  version,
  "|",
  names.length,
  "files |",
  zip.length,
  "bytes | SHA-256",
  sum,
);
