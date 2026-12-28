// The names and offsets come exclusively from the bundled PDF.js asset index.
const asset = (name) => new URL("vendor/" + name, import.meta.url);
const packs = new Map();
let index;
async function load(name, format) {
  const response = await fetch(asset(name));
  if (!response.ok) throw Error("PDF asset unavailable: " + name);
  return response[format]();
}
export class AssetReader {
  async fetch({ kind, filename }) {
    index ??= load("index.json", "json");
    const entry = (await index)[kind + "/" + filename];
    if (
      !Array.isArray(entry) ||
      !["cMapUrl", "wasmUrl", "standardFontDataUrl"].includes(kind)
    )
      throw Error("Unknown PDF asset");
    if (!packs.has(kind)) packs.set(kind, load(kind + ".bin", "arrayBuffer"));
    const [offset, size] = entry;
    return new Uint8Array(await packs.get(kind), offset, size).slice();
  }
}
