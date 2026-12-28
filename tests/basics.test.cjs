const { test } = require("node:test");
const { strict: assert } = require("node:assert");
const { fixture, read, evaluate, mock, root } = require("./harness.cjs");
const { existsSync, readFileSync } = require("node:fs");
const path = require("node:path");
const R = evaluate("routes.js").PdfRoutes;
const core = evaluate("core.js").VimPDF;
const base = "https://docs.nvidia.com/dgx/dgx-spark/";
const pdf = base + "dgx-spark.pdf";
test("Public PDF addresses are escaped once, without leaking the fragment", () => {
  const orig = pdf + "?year=2026&word=R%26D+test#page=22";
  const u = new URL(R.viewer(R.inspect(orig)));
  assert.equal(u.origin, "https://docs.google.com");
  assert.equal(u.hash, "#page=22");
  assert.equal(
    R.viewer(R.inspect(pdf + "#page=110&anything=discard-me")),
    R.viewer(R.inspect(pdf)) + "#page=110",
  );
  assert.equal(R.viewer(R.inspect(pdf + "#secret")), R.viewer(R.inspect(pdf)));
  assert.equal(R.inspect("file:///example.pdf#page=42").page, 42);
  assert.deepEqual([...u.searchParams], [["url", orig.split("#")[0]]]);
});
test("Do not wrap a Drive file URL or an existing Google viewer", () => {
  for (const u of [
    "https://drive.google.com/file/d/ab_cd-123/view?usp=drive_open",
    "https://drive.google.com/open?id=abc_123-xyz",
    R.viewer(R.inspect(pdf)),
  ])
    assert.equal(R.viewer(R.inspect(u)), u);
  assert.equal(
    R.inspect("https://docs.google.com/document/d/a/edit").kind,
    "google",
  );
});
test("Reject local, private, signed, credentialed and non-web URLs", () => {
  for (const link of [
    "http://localhost/p.pdf",
    "http://printer.local/a.pdf",
    "http://fileserver/a.pdf",
    "http://127.1/test.pdf",
    "https://[::1]/test.pdf",
    "https://one.example.org:9443/p.pdf?access_token=z",
    pdf + "?X-Amz-Signature=0",
    pdf + "?sig=abc",
    pdf + "?sessionId=3",
    "https://example:pw@example.org/f.pdf",
    "file:///test.pdf",
    "javascript:void(0)",
    "blob:https://example.org/file",
    "data:text/plain,abc",
    "chrome://settings",
    "not a URL",
  ])
    assert.throws(() => R.viewer(R.inspect(link)), link);
});
test("Auto mode is limited to clean same-origin PDF clicks", () => {
  assert.equal(R.autoTarget(base, pdf), R.viewer(R.inspect(pdf)));
  assert.equal(
    R.autoTarget(base, pdf + "#page=2"),
    R.viewer(R.inspect(pdf)) + "#page=2",
  );
  assert.equal(
    R.autoTarget(base, base + "A.PDF"),
    R.viewer(R.inspect(base + "A.PDF")),
  );
  for (const u of [
    pdf + "?ticket=x",
    pdf + "?page=1",
    pdf + "#page=2&zoom=110",
    pdf + "#page=-1",
    pdf + "#foo#page=5",
    pdf + "/edit",
    base + "foo.html",
    "https://other.example.net/foo.pdf",
    "http://docs.nvidia.com/file.pdf",
    pdf + ";cookie",
  ])
    assert.equal(R.autoTarget(base, u), null, u);
});
test("Toolbar, keyboard, menu and local file handoff", async () => {
  const chrome = mock();
  evaluate("background.js", { chrome, PdfRoutes: R, importScripts() {} });
  const tab = { id: 4, url: pdf };
  await chrome.events.action(tab);
  assert.equal(chrome.opened.pop().url, R.viewer(R.inspect(pdf)));
  chrome.events.menu({ menuItemId: "view-link", linkUrl: pdf }, tab);
  assert.equal(chrome.opened.pop().url, R.viewer(R.inspect(pdf)));
  for (const url of [
    "file:///home/reader/my.pdf",
    pdf + "?token=abc",
    pdf + "?v=2",
    base,
  ]) {
    await chrome.events.action({ ...tab, url });
    const chosen = chrome.opened.pop().url;
    assert.match(chosen, /^chrome-extension:\/\/fake\/reader\.html#/);
    assert.ok(!chosen.includes(url));
    const data = chrome.prefs[chosen.split("#")[1]];
    if (url.includes("token"))
      assert.ok(!JSON.stringify(data).includes("token"));
    if (url.startsWith("file")) assert.equal(data.value, url);
  }
});
test("Manifest declares only required access and all boot files exist", () => {
  const m = JSON.parse(read("manifest.json"));
  assert.equal(m.manifest_version, 3);
  assert.equal(m.version, require("../package.json").version);
  assert.ok(
    !m.permissions.includes("tabs") && !m.permissions.includes("cookies"),
  );
  for (const s of m.content_scripts)
    for (const glob of s.matches)
      assert.match(glob, /^https:\/\/(docs|drive)\.google\.com\//);
  for (const f of [
    m.background.service_worker,
    ...Object.values(m.icons),
    ...m.content_scripts.flatMap((s) => [...s.js, ...s.css]),
    "routes.js",
    "reader.mjs",
    "navigation.mjs",
    "search.mjs",
    "reader.css",
    "reader.html",
    "links.js",
    "assets.mjs",
    "vendor/pdf.min.mjs",
    "vendor/pdf.worker.min.mjs",
  ])
    assert.ok(existsSync(path.join(root, f)), f);
});
test("All compressed character maps, standard fonts and image decoders fit their packs", () => {
  const entries = Object.entries(JSON.parse(read("vendor/index.json")));
  assert.ok(entries.length > 170);
  const packs = {};
  for (const [key, [offset, length]] of entries) {
    const [kind, f] = key.split("/");
    const data = (packs[kind] ??= readFileSync(
      path.join(root, "vendor", kind + ".bin"),
    ));
    assert.ok(offset >= 0 && length > 0 && offset + length <= data.length, key);
    if (f.endsWith(".wasm"))
      assert.ok(WebAssembly.validate(data.subarray(offset, offset + length)));
  }
});
test("Vim movement handles counts of pixels, half screens and document ends", () => {
  const w = fixture("<main></main>"),
    el = w.document.querySelector("main");
  const b = {
    clientHeight: 720,
    scrollHeight: 6000,
    scrollTop: 0,
    scrollLeft: 0,
  };
  w.addEventListener(
    "keydown",
    core.keyboard(() => b),
  );
  const key = (k) =>
    el.dispatchEvent(
      new w.KeyboardEvent("keydown", {
        key: k,
        bubbles: true,
        cancelable: true,
      }),
    );
  for (const [k, expected] of [
    ["j", 60],
    ["j", 120],
    ["k", 60],
    ["d", 420],
    ["u", 60],
    ["G", 6000],
    ["g", 6000],
    ["g", 0],
    [" ", 680],
  ]) {
    key(k);
    assert.equal(b.scrollTop, expected);
  }
  key("l");
  assert.equal(b.scrollLeft, 60);
  key("h");
  assert.equal(b.scrollLeft, 0);
  w.close();
});
test("No interception while typing, composing or using modified shortcuts", () => {
  const w = fixture(
    "<input><textarea></textarea><div contenteditable=true>text</div><select></select><div role=textbox></div>",
  );
  const b = { clientHeight: 720, scrollTop: 10 };
  w.addEventListener(
    "keydown",
    core.keyboard(() => b),
  );
  for (const el of w.document.body.children)
    assert.ok(
      el.dispatchEvent(
        new w.KeyboardEvent("keydown", {
          key: "j",
          bubbles: true,
          cancelable: true,
        }),
      ),
    );
  for (const key of ["isComposing", "ctrlKey", "metaKey", "altKey"])
    w.dispatchEvent(
      new w.KeyboardEvent("keydown", { key: "j", [key]: true, bubbles: true }),
    );
  assert.equal(b.scrollTop, 10);
  w.close();
});
test("Terminal and all Electric inks map black print to exact chosen ink and white paper to black", () => {
  assert.equal(Object.keys(core.modes).length, 6);
  assert.equal(Object.keys(core.inks).length, 15);
  for (const color of ["#00FF00", ...Object.values(core.inks)]) {
    const vals = core
      .paperMatrix(color, color !== "#00FF00")
      .split(" ")
      .map(Number);
    assert.equal(vals.length, 20);
    for (let i = 0; i < 3; i++) {
      const [a, b, c, , bias] = vals.slice(5 * i);
      assert.equal(
        Math.round(bias * 255),
        parseInt(color.slice(1 + 2 * i, 3 + 2 * i), 16),
      );
      assert.ok(Math.abs(a + b + c + bias) < 0.000001);
    }
  }
});
test("Theme persistence, device mode, temporary original color and ink choice", async () => {
  const w = fixture("<body></body>");
  let actual;
  const app = w.VimPDF.appearance((s) => (actual = s));
  assert.equal(actual.resolved, "light");
  app.set("night");
  assert.match(actual.filter, /invert/);
  app.cycle();
  assert.equal(actual.mode, "terminal");
  app.cycle();
  assert.equal(actual.mode, "electric");
  app.set("electric", "#00E5FF");
  app.original();
  assert.equal(actual.filter, "none");
  assert.ok(actual.peek);
  assert.equal(w.chrome.prefs.appearance.ink, "#00E5FF");
  app.original();
  assert.match(actual.filter, /url/);
  app.set("dark");
  assert.equal(actual.filter, "none");
  app.set("light");
  assert.equal(actual.filter, "none");
  w.close();
});
for (const url of [
  "https://docs.google.com/gview?url=file",
  "https://drive.google.com/file/d/example/view",
  "https://drive.google.com/viewer/main",
]) {
  test("Simulated viewer DOM · " + url, async () => {
    const w = fixture(
      '<title>Guide.pdf</title><div role="toolbar"></div><div role="main"><div style="overflow-y:auto"><div role="document"><div><img><h2>Page 1 of 2</h2></div></div></div></div>',
      url,
    );
    const doc = w.document.querySelector("[role=document]"),
      scroller = doc.parentElement;
    Object.defineProperty(doc, "clientWidth", { value: 600 });
    Object.defineProperty(scroller, "clientHeight", { value: 860 });
    w.eval(read("google.js"));
    await new Promise((done) => w.requestAnimationFrame(done));
    assert.ok(w.document.getElementById("vim-pdf-reader-tools"));
    const key = (k) =>
      w.dispatchEvent(
        new w.KeyboardEvent("keydown", {
          key: k,
          bubbles: true,
          cancelable: true,
        }),
      );
    key("j");
    key("d");
    assert.equal(scroller.scrollTop, 490);
    key("g");
    key("g");
    assert.equal(scroller.scrollTop, 0);
    key("t");
    key("t");
    key("t");
    assert.match(doc.style.getPropertyValue("--vpr-paper"), /invert/);
    key("p");
    assert.equal(doc.style.getPropertyValue("--vpr-paper"), "none");
    key("p");
    assert.match(doc.style.getPropertyValue("--vpr-paper"), /invert/);
    w.close();
  });
}
test("A regular Google landing page is left alone", async () => {
  const w = fixture(
    "<title>My Drive</title><main role=main>Drive</main>",
    "https://drive.google.com/file/d/example/view",
  );
  w.eval(read("google.js"));
  await new Promise((done) => w.requestAnimationFrame(done));
  assert.ok(!w.document.getElementById("vim-pdf-reader-tools"));
  w.close();
});
test("User-initiated site routing skips downloads and modified clicks", async () => {
  const w = fixture('<a href="' + pdf + '">PDF</a>', base);
  const pattern = "https://docs.nvidia.com/*";
  w.chrome.prefs.sites = [{ pattern }];
  const capture = w.addEventListener.bind(w);
  let listener, opened;
  w.addEventListener = (name, cb, opt) => {
    if (name === "click") listener = cb;
    else capture(name, cb, opt);
  };
  w.open = (u) => {
    opened = u;
  };
  const anchor = w.document.querySelector("a");
  anchor.target = "_blank";
  w.eval(read("links.js"));
  await new Promise((done) => setImmediate(done));
  const click = (opts = {}) => {
    opened = undefined;
    listener({
      isTrusted: true,
      button: 0,
      preventDefault() {},
      stopImmediatePropagation() {},
      composedPath: () => [anchor],
      ...opts,
    });
    return opened;
  };
  assert.equal(click(), R.viewer(R.inspect(pdf)));
  for (const key of [
    "shiftKey",
    "metaKey",
    "ctrlKey",
    "altKey",
    "defaultPrevented",
  ])
    assert.equal(click({ [key]: true }), undefined);
  assert.equal(click({ isTrusted: false }), undefined);
  anchor.download = "file.pdf";
  assert.equal(click(), undefined);
  anchor.removeAttribute("download");
  w.chrome.events.changed({ sites: { newValue: [] } }, "local");
  assert.equal(click(), undefined);
  w.close();
});
test("My Drive helper observes a native PDF drop, leaves upload to Google and opens a new matching row", async () => {
  const w = fixture(
    '<div role="grid"></div>',
    "https://drive.google.com/drive/my-drive",
  );
  let drop,
    opened = false;
  const listen = w.addEventListener.bind(w);
  w.addEventListener = (name, cb, opt) => {
    if (name === "drop") drop = cb;
    else listen(name, cb, opt);
  };
  w.HTMLElement.prototype.getClientRects = () => [{ width: 10, height: 10 }];
  w.eval(read("drive-drop.js"));
  assert.ok(w.document.getElementById("vpr-drop-guide"));
  drop({
    isTrusted: true,
    dataTransfer: {
      files: [
        {
          name: "Example.pdf",
          get arrayBuffer() {
            throw Error("No file reads");
          },
        },
      ],
    },
  });
  const row = w.document.createElement("div");
  row.setAttribute("role", "row");
  row.innerHTML = '<div role="gridcell"><strong>Example.pdf</strong></div>';
  row.ondblclick = () => {
    opened = true;
  };
  w.document.querySelector("[role=grid]").append(row);
  await new Promise((done) => setTimeout(done, 560));
  assert.equal(opened, true);
  w.close();
});
test("The Drive helper never opens an existing same-name row", async () => {
  const w = fixture(
    '<div role="row"><div role="gridcell"><strong>Example.pdf</strong></div></div>',
    "https://drive.google.com/drive/my-drive",
  );
  let drop,
    opened = false;
  const listen = w.addEventListener.bind(w);
  w.addEventListener = (name, cb, opt) => {
    if (name === "drop") drop = cb;
    else listen(name, cb, opt);
  };
  w.HTMLElement.prototype.getClientRects = () => [{ width: 10, height: 10 }];
  w.document.body.ondblclick = () => {
    opened = true;
  };
  w.eval(read("drive-drop.js"));
  drop({ isTrusted: true, dataTransfer: { files: [{ name: "Example.pdf" }] } });
  w.document.querySelector("strong").append(" ");
  await new Promise((done) => setTimeout(done, 470));
  assert.equal(opened, false);
  w.close();
});
test("Drive assistance is optional and only requests drive.google.com", async () => {
  const { pathToFileURL } = require("node:url");
  const { driveDrop } = await import(
    pathToFileURL(path.join(root, "drive.mjs"))
  );
  global.document = { getElementById: () => null };
  const calls = [];
  for (const allowed of [false, true]) {
    global.chrome = {
      permissions: {
        request: async (p) => {
          assert.deepEqual(p.origins, ["https://drive.google.com/*"]);
          return allowed;
        },
      },
      tabs: {
        create: async ({ url }) => {
          assert.equal(url, "https://drive.google.com/drive/my-drive");
          return { id: 100 };
        },
        get: async () => ({ status: "complete" }),
        onUpdated: { addListener() {}, removeListener() {} },
      },
      scripting: { executeScript: async (opt) => calls.push(opt) },
    };
    await driveDrop({ preventDefault() {} });
    assert.equal(calls.length, Number(allowed));
  }
  assert.deepEqual(calls[0], {
    target: { tabId: 100 },
    files: ["drive-drop.js"],
  });
});
test("Handle common arXiv paper URLs while abstract pages and unrecognized download endpoints stay local for review", async () => {
  const chrome = mock();
  evaluate("background.js", { chrome, PdfRoutes: R, importScripts() {} });
  for (const path of [
    "1706.03762",
    "1706.03762v7",
    "hep-th/9901001",
    "math.GT/0309136v2",
  ]) {
    const address = "https://arxiv.org/pdf/" + path;
    assert.equal(R.inspect(address).pdf, true);
    await chrome.events.action({ id: 8, url: address + "#page=2" });
    assert.equal(
      chrome.opened.pop().url,
      R.viewer(R.inspect(address)) + "#page=2",
    );
  }
  for (const url of [
    "https://arxiv.org/abs/1706.03762",
    "https://other.example.org/pdf/1706.03762",
    "https://other.example.org/article?format=pdf",
    "https://arxiv.org/pdf/1706.03762?ticket=xyz",
  ]) {
    await chrome.events.action({ id: 8, url });
    const action = chrome.opened.pop().url;
    assert.match(action, /^chrome-extension:/);
    const data = chrome.prefs[action.split("#")[1]];
    assert.equal(data.value, url.includes("other.example") ? url : "");
  }
});
test("Revoking a host in Chrome disables only its matching site shortcut", async () => {
  const chrome = mock(),
    removed = [];
  const a = { pattern: "https://a.example.org/*", id: "a" };
  const b = { pattern: "https://b.example.org/*", id: "b" };
  chrome.prefs.sites = [a, b];
  chrome.permissions.contains = async ({ origins }) =>
    origins.includes(b.pattern);
  chrome.scripting = {
    unregisterContentScripts: async ({ ids }) => removed.push(...ids),
  };
  evaluate("background.js", { chrome, PdfRoutes: R, importScripts() {} });
  await chrome.events.revoked({ origins: [a.pattern] });
  assert.deepEqual(chrome.prefs.sites, [b]);
  assert.deepEqual(removed, ["a"]);
});
