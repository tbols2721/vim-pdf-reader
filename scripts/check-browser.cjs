// Real Chromium regression for the installed ZIP, with an isolated synthetic PDF.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { chromium } = require("playwright-core");
const { unzipSync } = require("fflate");
const { PDFDocument } = require("pdf-lib");
const root = path.resolve(__dirname, "..");

async function check() {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "vim-pdf-browser-"));
  let context;
  try {
    const dir = path.join(folder, "extension");
    const zip = fs.readFileSync(
      path.join(root, "downloads/vim-pdf-reader.zip"),
    );
    for (const [name, bytes] of Object.entries(unzipSync(zip))) {
      assert.match(name, /^(?:[a-zA-Z0-9_-]+\/)?[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/);
      const destination = path.join(dir, name);
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      fs.writeFileSync(destination, bytes);
    }
    const sample = await PDFDocument.create();
    for (const lines of [
      ["infer-", "ence and inference"],
      ["state-", "of-the-art and state-of-the-art"],
      ["state-of-the-art"],
    ]) {
      const p = sample.addPage([450, 600]);
      p.drawText(lines.join("\n"), { x: 30, y: 300, lineHeight: 24 });
    }
    const fixture = path.join(folder, "wrap-test.pdf");
    fs.writeFileSync(fixture, await sample.save());
    const binary = process.env.CHROMIUM_PATH;
    context = await chromium.launchPersistentContext(
      path.join(folder, "profile"),
      {
        channel: binary ? undefined : "chromium",
        executablePath: binary || undefined,
        headless: true,
        ignoreDefaultArgs: ["--disable-extensions"],
        args: ["--disable-extensions-except=" + dir, "--load-extension=" + dir],
        viewport: { width: 1000, height: 900 },
      },
    );
    const worker =
      context
        .serviceWorkers()
        .find((w) => w.url().endsWith("/background.js")) ||
      (await context.waitForEvent("serviceworker", {
        predicate: (w) => w.url().endsWith("/background.js"),
        timeout: 30000,
      }));
    assert.match(
      worker.url(),
      /^chrome-extension:\/\/[a-p]{32}\/background\.js$/,
    );
    const extension = new URL(worker.url()).hostname;
    const page = context.pages()[0] || (await context.newPage());
    const errors = [];
    page.on("pageerror", (error) => errors.push(String(error)));
    await page.goto("chrome-extension://" + extension + "/reader.html");
    await page.locator("#choose").waitFor({ state: "visible" });
    assert.equal(await page.evaluate(() => chrome.runtime.id), extension);
    assert.ok(
      await page.evaluate(() => typeof CSS.highlights?.get === "function"),
    );
    await page.locator("#file").setInputFiles(fixture);
    await page.locator("#reader").waitFor({ state: "visible" });
    const text = (i) =>
      page
        .locator('.sheet[data-index="' + i + '"] .textLayer span')
        .allTextContents();
    await page.waitForFunction(
      () =>
        [
          ...document.querySelectorAll(
            '.sheet[data-index="0"] .textLayer span',
          ),
        ].some((s) => s.textContent === "infer-"),
      {},
      { timeout: 15000 },
    );
    const original = await text(0);
    assert.ok(
      original.includes("infer-") && original.includes("ence and inference"),
    );

    async function active(expected, i) {
      await page.waitForFunction(
        ({ expected, i }) => {
          const h = CSS.highlights.get("vpr-current");
          const r = h && [...h][0];
          return (
            document.querySelector("#result").textContent === expected &&
            r &&
            r.startContainer.parentElement.closest(".sheet").dataset.index ===
              String(i) &&
            r.getClientRects().length > 0
          );
        },
        { expected, i },
      );
      const hit = await page.evaluate(() => {
        const r = [...CSS.highlights.get("vpr-current")][0];
        return {
          start: r.startContainer.textContent,
          end: r.endContainer.textContent,
          endOffset: r.endOffset,
          text: r.toString(),
          rects: r.getClientRects().length,
        };
      });
      console.log(expected, "page", i + 1, hit);
      return hit;
    }
    async function find(term, result, index) {
      await page.keyboard.press("/");
      await page.locator("#query").waitFor({ state: "visible" });
      await page.locator("#query").fill(term);
      await page.locator("#query").press("Enter");
      return active(result, index);
    }
    async function next(key, result, index) {
      await page.keyboard.press(key);
      return active(result, index);
    }
    let hit = await find("inference", "1 / 2 matches", 0);
    assert.equal(hit.start, "infer-");
    assert.equal(hit.end, "ence and inference");
    assert.equal(hit.endOffset, 4);
    assert.ok(hit.rects > 1, "wrapped match must highlight both line spans");
    assert.equal((await next("n", "2 / 2 matches", 0)).text, "inference");
    assert.equal((await next("Shift+n", "1 / 2 matches", 0)).start, "infer-");
    await page.keyboard.press("Escape");
    assert.deepEqual(await text(0), original);
    hit = await find("state-of-the-art", "1 / 3 matches", 1);
    assert.equal(hit.start, "state-");
    const originalCompound = await text(1);
    assert.ok(
      originalCompound.includes("state-") &&
        originalCompound.includes("of-the-art and state-of-the-art"),
    );
    assert.equal(
      (await next("n", "2 / 3 matches", 1)).text,
      "state-of-the-art",
    );
    await next("n", "3 / 3 matches", 2);
    await page.keyboard.press("Escape");
    hit = await find("stateof-the-art", "1 / 1 match", 1);
    assert.equal(hit.start, "state-");
    await page.keyboard.press("Escape");
    assert.deepEqual(await text(1), originalCompound);
    assert.equal(
      await page.evaluate(() => CSS.highlights.get("vpr-current").size),
      0,
    );
    assert.deepEqual(errors, []);
    console.log(
      "Packaged Chrome extension: real PDF.js rendering, keyboard search, highlight geometry, and text preservation passed.",
    );
  } finally {
    if (context) await context.close();
    fs.rmSync(folder, { recursive: true, force: true });
  }
}
check().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
