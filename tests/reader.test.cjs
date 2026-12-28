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
test("Drop, render, zoom, find, move, theme, close and reject a non-PDF", async () => {
  const w = fixture(read("reader.html"), "https://reader.test/reader.html");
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
      fileURLToPath(input).startsWith(path.join(root, "vendor") + path.sep),
    );
    return new Response(await readFile(fileURLToPath(input)));
  };
  global.ResizeObserver = class {
    observe() {}
  };
  global.IntersectionObserver = class {
    constructor(cb) {
      this.cb = cb;
    }
    observe(el) {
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
    scrollHeight: { value: 2300 },
  });
  Object.defineProperty(w.HTMLElement.prototype, "offsetTop", {
    get() {
      return Number(this.dataset?.index || 0) * 720;
    },
  });
  await import(loadUrl("reader.mjs"));
  const drop = (file) => {
    const e = new w.Event("drop", { cancelable: true });
    Object.defineProperty(e, "dataTransfer", { value: { files: [file] } });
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
  const file = await PDFDocument.create();
  for (const line of ["First part", "Second finding", "Third part"]) {
    const page = file.addPage([450, 600]);
    page.drawText(line, { x: 30, y: 300 });
  }
  const local = new File([await file.save()], "private.pdf");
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
  await until(() => $("result").textContent === "1 / 1 pages");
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
  $("back").click();
  assert.ok($("reader").hidden);
  assert.equal($("stack").children.length, 0);
  drop(new File(["not pdf"], "wrong.pdf"));
  await until(() => $("notice").textContent.includes("no PDF header"));
  const locked = await readFile(path.join(__dirname, "fixtures", "locked.pdf"));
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
  w.close();
});
