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
  let context, originalManifest, manifestPath;
  try {
    const source = process.argv.includes("--source");
    const dir = source
      ? process.env.VIM_PDF_ROOT || root
      : path.join(folder, "extension");
    if (!source) {
      const zip = fs.readFileSync(
        path.join(root, "downloads/vim-pdf-reader.zip"),
      );
      for (const [name, bytes] of Object.entries(unzipSync(zip))) {
        assert.match(
          name,
          /^(?:[a-zA-Z0-9_-]+\/)?[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/,
        );
        const destination = path.join(dir, name);
        fs.mkdirSync(path.dirname(destination), { recursive: true });
        fs.writeFileSync(destination, bytes);
      }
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
    async function verifyHistory(link) {
      const requests = [];
      const record = request => { if (/^https?:/.test(request.url())) requests.push(request.url()); };
      context.on("request", record);
      await context.setOffline(true);
      try {
        await link.focus();
        const [notes] = await Promise.all([context.waitForEvent("page"), link.press("Enter")]);
        await notes.waitForLoadState("domcontentloaded");
        try {
          assert.equal(notes.url(), "chrome-extension://" + extension + "/whats-new.html");
          assert.equal(await notes.locator("h1").innerText(), "What's new");
          const ledger = JSON.parse(fs.readFileSync(path.join(dir,"changelog.json"),"utf8"));
          assert.equal(await notes.locator("section").count(),ledger.releases.length);
          for (const row of ledger.releases) {
            const section=notes.locator('section[data-version="'+row.version+'"]');
            assert.equal(await section.locator("time").innerText(),row.date);
            assert.deepEqual(await section.locator("li").allTextContents(),row.changes.map(c=>c.kind+": "+c.text));
          }
          assert.equal(await notes.locator("script").count(),0);
          await notes.setViewportSize({width:320,height:568});
          await notes.locator("html").evaluate(e=>{e.style.fontSize="200%";});
          assert.ok(await notes.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        } finally { await notes.close(); }
        assert.deepEqual(requests,[]);
      } finally { await context.setOffline(false); context.off("request",record); }
    }
    await page.locator("#prefs summary").click();
    await verifyHistory(page.locator('#prefs a[href="whats-new.html"]'));
    await page.locator("#choose").waitFor({state:"visible"});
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
    // Offscreen virtualized sheets may independently finish rendering while a
    // local history tab is open. The user's current page, its actual selectable
    // text, reading position and reader state must remain unchanged.
    const snapshot=()=>page.evaluate(()=>{
      const page=document.querySelector("#page").value;
      const sheet=document.querySelector('.sheet[data-index="'+(Number(page)-1)+'"]');
      return {url:location.href,title:document.title,page,
        mode:document.querySelector("#mode").value,
        offset:document.querySelector("#pages").scrollTop,
        text:[...sheet.querySelectorAll(".textLayer span")].map(x=>x.textContent),
        result:document.querySelector("#result").textContent,
        highlight:CSS.highlights.get("vpr-current")?.size};
    });
    const before=await snapshot();
    assert.equal(before.page,"2");
    assert.deepEqual(before.text,originalCompound);
    await page.locator("#help").click();
    await page.locator("#shortcuts").waitFor({state:"visible"});
    await verifyHistory(page.locator('#shortcuts a[href="whats-new.html"]'));
    assert.deepEqual(await snapshot(),before);
    await page.keyboard.press("Escape");
    assert.deepEqual(errors, []);
    if (source) {
      await page.evaluate(() =>
        chrome.storage.local.set({ unpackedReloadProbe: "preserved" }),
      );
      // Only mutate a dedicated test checkout, never the developer's source.
      let updatedVersion;
      if (process.env.VIM_PDF_ROOT) {
        manifestPath = path.join(dir, "manifest.json");
        originalManifest = fs.readFileSync(manifestPath);
        const manifest = JSON.parse(originalManifest);
        updatedVersion = manifest.version + ".1";
        manifest.version = updatedVersion;
        fs.writeFileSync(manifestPath, JSON.stringify(manifest));
      }
      const management = await context.newPage();
      await management.goto("chrome://extensions/");
      const card = management
        .locator("extensions-item")
        .filter({ hasText: "Vim PDF Reader" });
      await card.waitFor({ state: "visible" });
      // Chromium's management UI uses a developer-mode toggle and a
      // reload icon on the unpacked extension card.
      const developer = management.locator("#devMode");
      if ((await developer.getAttribute("aria-pressed")) === "false")
        await developer.click();
      await card.locator("#dev-reload-button").click();

      const reopened = await context.newPage();
      // The reload unloads the old worker before the extension becomes
      // available again. Retry only this transient navigation failure.
      for (let attempt = 0; ; attempt++) {
        try {
          await reopened.goto(
            "chrome-extension://" + extension + "/reader.html",
          );
          break;
        } catch (error) {
          if (attempt >= 40 || !String(error).includes("ERR_BLOCKED_BY_CLIENT"))
            throw error;
          await new Promise((resolve) => setTimeout(resolve, 250));
        }
      }
      assert.equal(await reopened.evaluate(() => chrome.runtime.id), extension);
      if (updatedVersion)
        assert.equal(
          await reopened.evaluate(() => chrome.runtime.getManifest().version),
          updatedVersion,
        );
      assert.equal(
        await reopened.evaluate(
          async () =>
            (await chrome.storage.local.get("unpackedReloadProbe"))
              .unpackedReloadProbe,
        ),
        "preserved",
      );
      await reopened.locator("#choose").waitFor({ state: "visible" });
      await reopened.locator("#file").setInputFiles(fixture);
      await reopened.locator("#reader").waitFor({ state: "visible" });
      await reopened.waitForFunction(() =>
        [...document.querySelectorAll(".textLayer span")].some(
          (s) => s.textContent === "infer-",
        ),
      );
      console.log(
        "Unpacked extension reload: same extension ID, storage and PDF rendering passed.",
      );
    }
    console.log(
      (source ? "Unpacked" : "Packaged") +
        " Chrome extension: real PDF.js rendering, keyboard search, highlight geometry, and text preservation passed.",
    );
  } finally {
    if (context) await context.close();
    if (originalManifest) fs.writeFileSync(manifestPath, originalManifest);
    fs.rmSync(folder, { recursive: true, force: true });
  }
}
check().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
