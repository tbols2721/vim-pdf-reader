/* Simulate the extension DOM and Chrome APIs. PDF parsing and canvas painting are real. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL, fileURLToPath } = require("node:url");
const { readFile } = require("node:fs/promises");
const { createCanvas } = require("@napi-rs/canvas");
const { PDFDocument } = require("pdf-lib");
const { fixture, read, root } = require("./harness.cjs");
const tick = () => new Promise((resolve) => setTimeout(resolve, 15));
async function until(check) {
  for (let i = 0; i < 200; i++) {
    if (check()) return;
    await tick();
  }
  throw Error(
    "Timed out: " +
      check +
      " " +
      document.getElementById("notice")?.textContent,
  );
}
test("Local PDF reader integration", async (t) => {
  const w = fixture(read("reader.html"), "https://reader.test/reader.html");
  t.after(() => w.close());
  const $ = (id) => w.document.getElementById(id);
  const loadUrl = (f) => pathToFileURL(path.resolve(root, f)).href;
  w.chrome.runtime.getURL = loadUrl;
  const env = [
    "document",
    "history",
    "location",
    "VimPDF",
    "PdfRoutes",
    "chrome",
    "matchMedia",
    "Option",
    "innerWidth",
    "devicePixelRatio",
  ];
  for (const key of env) global[key] = w[key];
  global.window = w;
  global.addEventListener = w.addEventListener.bind(w);
  global.fetch = async (input) => {
    assert.ok(
      fileURLToPath(input).startsWith(path.join(root, "vendor") + path.sep) ||
        fileURLToPath(input) === path.join(root, "practice.pdf"),
    );
    return new Response(await readFile(fileURLToPath(input)));
  };
  global.CSS = { highlights: new Map(), supports: () => false };
  global.Highlight = class extends Set {};
  global.ResizeObserver = class {
    observe() {}
  };
  let observer;
  global.IntersectionObserver = class {
    constructor(cb) {
      this.cb = cb;
      observer = this;
    }
    observe(el) {
      if (Number(el.dataset.index) < 3)
        queueMicrotask(() => this.cb([{ target: el, isIntersecting: true }]));
    }
    disconnect() {}
  };
  w.HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  w.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  w.HTMLCanvasElement.prototype.getContext = function () {
    if (
      !this._surface ||
      this._surface.width !== this.width ||
      this._surface.height !== this.height
    )
      this._surface = createCanvas(this.width, this.height);
    this._surface.remove = () => {};
    return this._surface.getContext("2d");
  };
  Object.defineProperties($("pages"), {
    clientHeight: { value: 540 },
    clientWidth: { value: 600 },
    scrollHeight: {
      get() {
        return $("stack").children.length * 720 + 80;
      },
    },
  });
  Object.defineProperty(w.HTMLElement.prototype, "offsetTop", {
    get() {
      return Number(this.dataset?.index || 0) * 720;
    },
  });
  Object.defineProperty(w.HTMLElement.prototype, "offsetHeight", {
    get() {
      return this.dataset?.index != null ? 700 : 0;
    },
  });
  await import(loadUrl("reader.mjs"));
  const drop = (...files) => {
    const e = new w.Event("drop", { cancelable: true });
    Object.defineProperty(e, "dataTransfer", { value: { files } });
    w.dispatchEvent(e);
  };
  const key = (k, el = w) =>
    el.dispatchEvent(
      new w.KeyboardEvent("keydown", {
        key: k,
        bubbles: true,
        cancelable: true,
      }),
    );
  const type = (keys) => {
    for (const k of keys) key(k);
  };
  const file = await PDFDocument.create();
  for (const line of ["First part part", "Second finding", "Third part"]) {
    const page = file.addPage([450, 600]);
    page.drawText(line, { x: 30, y: 300 });
  }
  const local = new File([await file.save()], "private.pdf");
  const locked = await readFile(path.join(__dirname, "fixtures", "locked.pdf"));
  const wrong = new File(["not pdf"], "wrong.pdf");
  const savedKey = () =>
    Object.keys(w.chrome.prefs).find((k) => k.startsWith("place:"));
  await t.test("Drop, render, zoom, find, move and change ink", async () => {
    drop(local);
    await until(() => $("stack").querySelectorAll("canvas").length === 3);
    assert.equal($("total").textContent, "/ 3");
    assert.equal($("documentName").textContent, "private.pdf");
    assert.ok(!$("reader").hidden);
    assert.equal($("stack").querySelector("canvas").width, 560);
    key("j");
    assert.equal($("pages").scrollTop, 60);
    key("+");
    await until(() => $("stack").querySelector("canvas")?.width >= 672);
    key("/");
    assert.equal(document.activeElement, $("query"));
    $("query").value = "finding";
    key("Enter", $("query"));
    await until(() => $("result").textContent === "1 / 1 match");
    assert.equal($("page").value, "2");
    key("Escape");
    $("mode").value = "electric";
    $("mode").dispatchEvent(new w.Event("change"));
    assert.ok(!$("ink").hidden);
    key("p");
    assert.equal(
      document.documentElement.style.getPropertyValue("--paper"),
      "none",
    );
    assert.equal(w.chrome.opened.length, 0);
  });
  await t.test(
    "Find each occurrence, reverse, wrap around and clear search",
    async () => {
      const find = new w.KeyboardEvent("keydown", {
        key: "f",
        ctrlKey: true,
        cancelable: true,
      });
      w.dispatchEvent(find);
      assert.ok(find.defaultPrevented);
      assert.equal(document.activeElement, $("query"));
      $("query").value = "PART";
      key("Enter", $("query"));
      await until(() => $("result").textContent === "1 / 3 matches");
      assert.equal($("page").value, "1");
      for (const [command, index, page] of [
        ["n", 2, 1],
        ["n", 3, 3],
        ["n", 1, 1],
        ["N", 3, 3],
        ["N", 2, 1],
      ]) {
        key(command);
        assert.equal($("page").value, String(page));
        assert.equal($("result").textContent, index + " / 3 matches");
      }
      key("Escape");
      assert.equal($("query").value, "");
      assert.ok($("search").hidden);
    },
  );
  await t.test(
    "A cancelled page edit preserves the location and an empty field is safe",
    async () => {
      type("2G");
      const top = $("pages").scrollTop;
      $("page").focus();
      $("page").value = "3";
      key("Escape", $("page"));
      assert.equal($("pages").scrollTop, top);
      assert.equal($("page").value, "2");
      $("page").focus();
      $("page").value = "";
      key("Enter", $("page"));
      assert.equal($("page").value, "2");
      $("page").focus();
      $("page").value = "3";
      key("Enter", $("page"));
      assert.equal($("page").value, "3");
      type("''");
      assert.equal($("page").value, "2");
    },
  );
  await t.test(
    "Reject a bad file, multiple files and a cancelled password without losing the open PDF",
    async () => {
      drop(wrong);
      await until(() => $("toast").textContent.includes("no PDF header"));
      drop(local, wrong);
      assert.match($("toast").textContent, /one PDF/);
      drop(new File([locked], "locked.pdf"));
      await until(() => $("password").open);
      $("cancel").click();
      assert.equal($("documentName").textContent, "private.pdf");
      assert.equal($("page").value, "2");
      assert.ok(!$("reader").hidden);
      assert.equal(savedKey(), undefined);
    },
  );
  await t.test(
    "Page fit, rotation, focus mode and opt-in marks persist only on request",
    async () => {
      type("2G2jma");
      key("r");
      key("f");
      assert.equal($("fullPage").getAttribute("aria-pressed"), "true");
      key("F");
      assert.ok(document.body.classList.contains("focused"));
      key("Escape");
      assert.ok(!document.body.classList.contains("focused"));
      key("b");
      assert.ok($("book").open);
      assert.match($("marks").textContent, /a · p. 2/);
      assert.equal(savedKey(), undefined);
      assert.equal($("remember").checked, false);
      $("remember").click();
      $("book").close();
      const keyName = savedKey();
      assert.ok(keyName);
      $("back").click();
      const saved = w.chrome.prefs[keyName];
      assert.equal(saved.page, 2);
      assert.equal(saved.rotation, 90);
      assert.equal(saved.fitPage, true);
      assert.equal(saved.marks.a.page, 2);
      assert.doesNotMatch(
        JSON.stringify(w.chrome.prefs),
        /private\.pdf|First part|finding|locked\.pdf/,
      );
      drop(local);
      await until(() => $("stack").querySelector("canvas"));
      assert.equal($("page").value, "2");
      assert.equal($("remember").checked, true);
      assert.equal($("fullPage").getAttribute("aria-pressed"), "true");
      type("3G'a");
      assert.equal($("page").value, "2");
      key("b");
      $("marks").querySelector("[aria-label='Remove mark a']").click();
      assert.equal($("marks").children.length, 0);
      assert.equal(Object.keys(w.chrome.prefs[keyName].marks).length, 0);
      $("remember").click();
      $("book").close();
      assert.equal(savedKey(), undefined);
      $("back").click();
      drop(local);
      await until(() => $("stack").querySelector("canvas"));
      assert.equal($("page").value, "1");
      assert.equal($("remember").checked, false);
    },
  );
  await t.test(
    "Reject invalid files, retry passwords and forget them after closing",
    async () => {
      $("back").click();
      assert.ok($("reader").hidden);
      assert.equal($("stack").children.length, 0);
      drop(wrong);
      await until(() => $("notice").textContent.includes("no PDF header"));
      drop(new File([locked], "locked.pdf"));
      await until(() => $("password").open);
      const unlock = (value) => {
        $("pass").value = value;
        $("unlock").dispatchEvent(new w.Event("submit", { cancelable: true }));
      };
      unlock("wrong");
      await until(() => $("password").open);
      assert.match($("why").textContent, /incorrect/i);
      assert.equal($("pass").value, "");
      unlock("read-test");
      await until(() => $("stack").querySelector("canvas"));
      assert.equal($("pass").value, "");
      assert.equal($("total").textContent, "/ 1");
      $("back").click();
      drop(new File([locked], "locked.pdf"));
      await until(() => $("password").open);
      $("cancel").click();
      assert.ok($("reader").hidden);
      assert.equal($("pass").value, "");
      assert.ok(!JSON.stringify(w.chrome.prefs).includes("read-test"));
    },
  );
  await t.test(
    "Search a 216-page mixed-size PDF and unload offscreen canvases",
    async () => {
      const large = await PDFDocument.create();
      for (let i = 1; i <= 216; i++) {
        const page = large.addPage(i % 2 ? [300, 400] : [400, 300]);
        if (i === 110 || i === 216)
          page.drawText("target " + i, { x: 20, y: 120 });
      }
      drop(new File([await large.save()], "large.pdf"));
      await until(() => $("stack").querySelectorAll("canvas").length === 3);
      const items = Array.from($("stack").children);
      assert.equal(items.length, 216);
      key("/");
      $("query").value = "target";
      key("Enter", $("query"));
      await until(() => $("result").textContent === "1 / 2 matches");
      assert.equal($("page").value, "110");
      observer.cb(
        items.map((target, index) => ({
          target,
          isIntersecting: index === 109,
        })),
      );
      await until(() => items[109].querySelector("canvas"));
      assert.equal($("stack").querySelectorAll("canvas").length, 1);
      assert.ok(!items[0].querySelector("canvas"));
      key("n");
      assert.equal($("page").value, "216");
      key("Escape");
      type("''");
      assert.equal($("page").value, "110");
      key("/");
      $("query").value = "missing";
      key("Enter", $("query"));
      key("Escape");
      await tick();
      assert.equal($("result").textContent, "");
      assert.ok($("search").hidden);
      $("back").click();
    },
  );
  await t.test(
    "Practice PDF works offline with real outline, page links, text and jump-back",
    async () => {
      $("demo").click();
      await until(
        () =>
          $("outline").querySelectorAll("button").length === 3 &&
          $("stack").querySelectorAll(".pageLinks button").length === 3,
      );
      assert.equal($("documentName").textContent, "Practice.pdf");
      $("stack").querySelector(".pageLinks button").click();
      await until(() => $("page").value === "2");
      key("b");
      $("outline").querySelectorAll("button")[2].click();
      await until(() => $("page").value === "3");
      assert.equal($("book").open, false);
      type("''");
      assert.equal($("page").value, "2");
      key("/");
      $("query").value = "orbit";
      key("Enter", $("query"));
      await until(() => $("result").textContent === "1 / 3 matches");
      await until(() => CSS.highlights.get("vpr-hits").size === 3);
      const active = () => [...CSS.highlights.get("vpr-current")][0];
      assert.equal(active().toString(), "orbit");
      const first = active();
      assert.equal($("page").value, "2");
      key("n");
      assert.equal($("page").value, "2");
      assert.notEqual(active(), first);
      assert.equal(active().toString(), "orbit");
      key("n");
      assert.equal($("page").value, "3");
      key("Escape");
      assert.equal(CSS.highlights.get("vpr-hits").size, 0);
      key("r");
      await until(
        () => $("stack").querySelectorAll(".pageLinks button").length === 3,
      );
      const rotated = $("stack").querySelector(".pageLinks button");
      assert.ok(
        Math.abs(parseFloat(rotated.style.left) - (100 * 66) / 640) < 0.01,
      );
      rotated.click();
      await until(() => $("page").value === "2");
      assert.equal(w.chrome.opened.length, 0);
      $("back").click();
    },
  );
  await t.test(
    "Search line-wrapped words and compounds without changing selectable text",
    async () => {
      const sample = await PDFDocument.create();
      for (const lines of [
        ["infer-", "ence and inference"],
        ["state-", "of-the-art and state-of-the-art"],
        ["state-of-the-art"],
      ]) {
        const page = sample.addPage([450, 600]);
        page.drawText(lines.join("\n"), { x: 30, y: 300, lineHeight: 24 });
      }
      drop(new File([await sample.save()], "wrap-test.pdf"));
      await until(
        () => $("stack").querySelectorAll(".textLayer span").length >= 5,
      );
      const active = () => [...CSS.highlights.get("vpr-current")][0];
      const text = () =>
        Array.from(
          $("stack").querySelectorAll(".textLayer span"),
          (s) => s.textContent,
        );
      const original = text();
      assert.ok(original.includes("infer-"));
      assert.ok(original.includes("state-"));
      async function find(term, result) {
        key("/");
        $("query").value = term;
        key("Enter", $("query"));
        await until(() => $("result").textContent === result);
      }
      await find("inference", "1 / 2 matches");
      assert.equal(active().startContainer.textContent, "infer-");
      assert.equal(active().endContainer.textContent, "ence and inference");
      assert.equal(active().endOffset, 4);
      key("n");
      assert.equal(active().toString(), "inference");
      key("N");
      assert.equal(active().startContainer.textContent, "infer-");
      key("Escape");
      await find("state-of-the-art", "1 / 3 matches");
      assert.equal($("page").value, "2");
      assert.equal(active().startContainer.textContent, "state-");
      key("n");
      assert.equal(active().toString(), "state-of-the-art");
      key("n");
      assert.equal($("page").value, "3");
      key("Escape");
      // A hyphen inside a line is never treated as a wrap.
      await find("stateof-the-art", "1 / 1 match");
      assert.equal($("page").value, "2");
      key("Escape");
      assert.deepEqual(text(), original);
      $("back").click();
    },
  );
  await t.test(
    "Report missing bindings and clear only saved places",
    async () => {
      const prefs = w.chrome.prefs;
      prefs["place:aaaaaaaa:234"] = { page: 3 };
      prefs["place:bbbbbbbb:123"] = { page: 2 };
      prefs.sites = [{ pattern: "https://example.org/*" }];
      $("prefs").open = true;
      await until(() => $("savedCount").textContent.includes("2 PDFs"));
      assert.match($("bindings").textContent, /Unassigned/);
      assert.match($("bindings").textContent, /Alt\+Shift\+O/);
      assert.match($("savedCount").textContent, /2 PDFs/);
      $("forget").click();
      assert.ok($("confirmClear").open);
      assert.ok(savedKey());
      await $("clearPlaces").onclick();
      assert.equal(savedKey(), undefined);
      assert.ok($("forget").hidden);
      assert.equal(prefs.appearance.mode, "electric");
      assert.equal(prefs.sites.length, 1);
    },
  );
});
