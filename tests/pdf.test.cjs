const { test } = require("node:test");
const assert = require("node:assert/strict");
const { pathToFileURL, fileURLToPath } = require("node:url");
const { readFile } = require("node:fs/promises");
const path = require("node:path");
const { PDFDocument, StandardFonts, rgb } = require("pdf-lib");
const { createCanvas } = require("@napi-rs/canvas");
const { root } = require("./harness.cjs");
const base = pathToFileURL(root + "/");
const url = (f) => new URL(f, base).href;
async function load(bytes) {
  const engine = await import(url("vendor/pdf.min.mjs"));
  const { AssetReader } = await import(url("assets.mjs"));
  engine.GlobalWorkerOptions.workerSrc = url("vendor/pdf.worker.min.mjs");
  return engine.getDocument({
    data: new Uint8Array(bytes),
    BinaryDataFactory: AssetReader,
    useWorkerFetch: false,
    useSystemFonts: false,
    disableWorkerRendering: true,
    enableXfa: false,
  });
}
// Supply local extension assets and fail every network attempt during the test.
const requested = [];
global.fetch = async (input) => {
  const file = fileURLToPath(input);
  assert.ok(file.startsWith(path.join(root, "vendor") + path.sep));
  requested.push(path.basename(file));
  return new Response(await readFile(file));
};
test("Render and extract text on a multi-page file using the bundled worker and fonts", async () => {
  const sample = await PDFDocument.create();
  const font = await sample.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= 4; i++) {
    const page = sample.addPage(i % 2 ? [300, 450] : [450, 300]);
    page.drawRectangle({
      x: 20,
      y: 10,
      width: 50,
      height: 50,
      color: rgb(0.1, 0.2, 0.8),
    });
    page.drawText("Local sample " + i, { x: 30, y: 150, size: 20, font });
  }
  const task = await load(await sample.save());
  try {
    const pdf = await task.promise;
    assert.equal(pdf.numPages, 4);
    for (const n of [1, 4, 2, 3]) {
      const page = await pdf.getPage(n);
      const viewport = page.getViewport({ scale: 1 });
      const canvas = createCanvas(viewport.width, viewport.height);
      await page.render({ canvas, viewport, background: "white" }).promise;
      const ctx = canvas.getContext("2d");
      assert.ok(ctx.getImageData(35, viewport.height - 30, 1, 1).data[2] > 160);
      assert.ok(ctx.getImageData(35, viewport.height - 30, 1, 1).data[0] < 50);
      const text = await page.getTextContent();
      assert.equal(text.items.map((i) => i.str).join(""), "Local sample " + n);
      assert.ok(
        ctx
          .getImageData(25, viewport.height - 175, 180, 30)
          .data.some((v) => v < 100),
      );
    }
    assert.ok(requested.includes("standardFontDataUrl.bin"));
  } finally {
    await task.destroy();
  }
});
test("Report corrupt contents without a remote conversion", async () => {
  const task = await load(Buffer.from("%PDF-1.7\nincorrect"));
  try {
    await assert.rejects(task.promise, /Invalid PDF/);
  } finally {
    await task.destroy();
  }
});
