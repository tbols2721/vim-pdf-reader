const { test } = require("node:test");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const path = require("node:path");
const { root, fixture, evaluate, read } = require("./harness.cjs");
const load = (f) => import(pathToFileURL(path.join(root, f)).href);
const core = evaluate("core.js").VimPDF;
function setup() {
  const w = fixture("<main></main><input>");
  const box = {
    clientHeight: 750,
    scrollHeight: 216000,
    scrollTop: 0,
    scrollLeft: 0,
  };
  const nav = core.navigation({
    read: () => ({
      page: Math.floor(box.scrollTop / 1000) + 1,
      offset: (box.scrollTop % 1000) / 1000,
      left: box.scrollLeft,
    }),
    size: () => 216,
    seek: ({ page, offset, left, end }) => {
      box.scrollTop = end ? 215250 : (page - 1 + offset) * 1000;
      box.scrollLeft = left;
    },
  });
  const handle = core.keyboard(() => box, {}, nav);
  w.addEventListener("keydown", handle);
  const key = (key, el = w, extra = {}) =>
    el.dispatchEvent(
      new w.KeyboardEvent("keydown", {
        key,
        bubbles: true,
        cancelable: true,
        ...extra,
      }),
    );
  const type = (text) => {
    for (const k of text) key(k);
  };
  return { w, box, nav, key, type };
}
test("Counts and jumps clamp to the document, including a real Shift event", () => {
  const { w, box, key, type } = setup();
  type("110");
  key("Shift");
  key("G");
  assert.equal(box.scrollTop, 109000);
  type("2]");
  assert.equal(box.scrollTop, 111000);
  type("3[");
  assert.equal(box.scrollTop, 108000);
  type("3j");
  assert.equal(box.scrollTop, 108180);
  type("2k");
  assert.equal(box.scrollTop, 108060);
  type("999gg");
  assert.equal(box.scrollTop, 215000);
  type("gg");
  assert.equal(box.scrollTop, 0);
  type("G");
  assert.equal(box.scrollTop, 215250);
  type("''");
  assert.equal(box.scrollTop, 0);
  type("''");
  assert.equal(box.scrollTop, 215250);
  w.close();
});
test("Letter marks restore vertical and horizontal position, survive resizing and can be removed", () => {
  const { w, box, nav, type } = setup();
  type("12G3j2lma");
  assert.deepEqual(
    { ...nav.marks.get("a") },
    { page: 12, offset: 0.18, left: 120 },
  );
  type("99G'a");
  assert.equal(box.scrollTop, 11180);
  assert.equal(box.scrollLeft, 120);
  type("''");
  assert.equal(box.scrollTop, 98000);
  nav.remove("a");
  type("'a");
  assert.equal(box.scrollTop, 98000);
  nav.reset({
    b: { page: 1, left: 0, offset: 0.5 },
    c: { page: 9999, offset: 0.2, left: 0 },
    d: { page: 1, left: "", offset: 1 },
  });
  assert.equal(nav.marks.size, 1);
  type("'b");
  assert.equal(box.scrollTop, 500);
  w.close();
});
test("Esc, typing focus, and modified shortcuts cancel incomplete commands", () => {
  const { w, box, type, key, nav } = setup();
  type("19");
  key("Escape");
  type("G");
  assert.equal(box.scrollTop, 215250);
  type("16");
  key("0", w.document.querySelector("input"));
  type("gg");
  assert.equal(box.scrollTop, 0);
  type("m");
  key("b", w, { ctrlKey: true });
  type("a");
  assert.equal(nav.marks.size, 0);
  type("g");
  key("g", w, { isComposing: true });
  type("j");
  assert.equal(box.scrollTop, 60);
  w.close();
});
for (const url of [
  "https://drive.google.com/file/d/example/view",
  "https://docs.google.com/gview?url=example",
]) {
  test(
    "216 virtual pages with only four loaded headings · " + url,
    async () => {
      const w = fixture(
        '<title>Guide.pdf</title><div role=main><div style="overflow-y:auto"><div role=document></div></div></div>',
        url + "#page=116",
      );
      const doc = w.document.querySelector("[role=document]"),
        box = doc.parentElement;
      Object.defineProperty(doc, "clientWidth", { value: 800 });
      Object.defineProperties(box, {
        clientHeight: { value: 1075 },
        scrollHeight: { value: 227064 },
      });
      box.getBoundingClientRect = () => ({ top: 128 });
      for (let i = 0; i < 216; i++) {
        const el = w.document.createElement("div");
        Object.defineProperty(el, "offsetHeight", { value: 1035 });
        el.getBoundingClientRect = () => ({
          top: 128 + 1051 * i - box.scrollTop,
        });
        if (i < 4) el.innerHTML = "<img><h2>Page " + (i + 1) + " of 216</h2>";
        doc.append(el);
      }
      w.eval(read("google.js"));
      await new Promise((resolve) => w.requestAnimationFrame(resolve));
      const type = (s) => {
        for (const key of s)
          w.dispatchEvent(
            new w.KeyboardEvent("keydown", {
              key,
              cancelable: true,
              bubbles: true,
            }),
          );
      };
      assert.equal(box.scrollTop, 115 * 1051);
      type("110G");
      assert.equal(box.scrollTop, 114559);
      type("2jmz");
      type("216G");
      assert.equal(box.scrollTop, 225965);
      type("'z");
      assert.equal(box.scrollTop, 114679);
      type("''");
      assert.equal(box.scrollTop, 225965);
      type("gg");
      assert.equal(box.scrollTop, 0);
      assert.ok(doc.hasAttribute("data-vpr-pages"));
      w.close();
    },
  );
}
test("Resume records are kept separate by PDF ID and file size and validated", async () => {
  const { documentKey, parsePlace } = await load("navigation.mjs");
  const a = { fingerprints: ["11223344556677", null] };
  assert.notEqual(documentKey(a, 100), documentKey(a, 99));
  assert.equal(documentKey({ fingerprints: ["file.pdf"] }, 100), null);
  assert.equal(parsePlace({ page: 217 }, 216), null);
  assert.equal(parsePlace({ page: 0 }, 216), null);
  assert.equal(
    parsePlace({ page: 1, zoom: Infinity, rotation: 9 }, 216).rotation,
    0,
  );
  assert.equal(parsePlace({ page: 1, zoom: Infinity }, 216).zoom, 1);
});
test("Local links accept named destinations and page references, reject missing targets", async () => {
  const { destination, webLink } = await load("navigation.mjs");
  const file = {
    numPages: 8,
    getDestination: async (n) =>
      n === "contents" ? [{ num: 9 }, { name: "XYZ" }, 0, 750] : null,
    getPageIndex: async (r) => r.num - 6,
    getPage: async () => ({
      rotate: 0,
      getViewport: () => ({
        height: 1000,
        convertToViewportPoint: (x, y) => [x, 1000 - y],
      }),
    }),
  };
  const pt = await destination(file, "contents", 0);
  assert.equal(pt.page, 4);
  assert.ok(Math.abs(pt.offset - 0.232) < 0.00001);
  assert.equal((await destination(file, [0, { name: "Fit" }], 0)).page, 1);
  assert.equal(await destination(file, "missing", 0), null);
  assert.equal(await destination(file, [8], 0), null);
  for (const link of [
    "javascript:alert(1)",
    "data:text/plain,a",
    "file:///a",
    "https://example:pw@domain.example/",
    "chrome://settings/",
  ])
    assert.equal(webLink(link), null);
  assert.equal(webLink("https://example.org/a"), "https://example.org/a");
});
test("Rotated PDF links land within their target rectangles, with safe web links", async () => {
  const { pageLinks, outlineList } = await load("navigation.mjs");
  const w = fixture("<main></main>");
  global.document = w.document;
  let visited;
  const follow = (d) => (visited = d);
  const a = pageLinks(
    [
      { subtype: "Link", rect: [180, 12, 60, 24], dest: "target" },
      { subtype: "Link", rect: [2, 5, 8, 10], url: "https://example.org/" },
      { subtype: "Link", rect: [1, 1, 2, 2], url: "javascript:x" },
    ],
    { width: 240, height: 120, convertToViewportPoint: (x, y) => [x, y] },
    follow,
  );
  assert.equal(a.children.length, 2);
  assert.equal(a.children[0].style.left, "25%");
  assert.equal(a.children[0].style.width, "50%");
  assert.equal(a.children[1].rel, "noopener noreferrer");
  a.firstElementChild.click();
  assert.equal(visited, "target");
  const outline = outlineList(
    [{ title: "A", items: [{ title: "<img src=x>", dest: "chapter" }] }],
    follow,
  );
  assert.equal(outline.children.length, 2);
  assert.ok(!outline.querySelector("img"));
  outline.querySelector("button").click();
  assert.equal(visited, "chapter");
  w.close();
});
test("Search visits repeated matches and spans PDF text fragments, ligatures and line breaks", async () => {
  const { normalize, countMatches, matchLocations, textRanges } =
    await load("search.mjs");
  const runs = [
    { str: "DG" },
    { str: "X", hasEOL: true },
    { str: " Spark   DGX  Spark " },
    { str: "oﬃce" },
  ];
  const word = normalize("DGX Spark");
  assert.equal(countMatches(runs, word), 2);
  assert.equal(countMatches(runs, "office"), 1);
  assert.deepEqual(matchLocations(runs, word)[0], [
    [0, 0],
    [2, 6],
  ]);
  assert.deepEqual(matchLocations(runs, "office")[0], [
    [3, 0],
    [3, 4],
  ]);
  const w = fixture("<div></div>");
  const nodes = runs.map(({ str }) => {
    const span = w.document.createElement("span");
    span.textContent = str;
    w.document.body.append(span);
    return span;
  });
  const ranges = textRanges(runs, nodes, word);
  assert.equal(ranges.length, 2);
  assert.equal(ranges[1].toString(), "DGX  Spark");
  w.close();
});
test("Search highlights decomposed accents split between spans, and Unicode case variants", async () => {
  const { normalize, countMatches, matchLocations } = await load("search.mjs");
  const runs = [
    { str: "Cafe" },
    { str: "\u0301  🍵 CAFÉ " },
    { str: " ΚΟΣΜΟΣ " },
    { str: "co\u00adoperate" },
  ];
  const term = normalize("Café");
  assert.equal(countMatches(runs, term), 2);
  assert.deepEqual(matchLocations(runs, term), [
    [
      [0, 0],
      [1, 1],
    ],
    [
      [1, 6],
      [1, 10],
    ],
  ]);
  assert.equal(
    matchLocations(
      runs,
      normalize("κόσμος".normalize("NFD").replace(/\p{M}/gu, "")),
    ).length,
    1,
  );
  assert.deepEqual(matchLocations(runs, "cooperate"), [
    [
      [3, 0],
      [3, 10],
    ],
  ]);
});

test("Wrap aliases preserve literal queries, offsets, and non-endpoint hyphens", async () => {
  const { normalize, countMatches, matchLocations, textRanges } =
    await load("search.mjs");
  const runs = [
    { str: "Café  co-", hasEOL: true },
    { str: "oper-", hasEOL: true },
    { str: "ation (x+y) co-operation" },
    { str: " end-", hasEOL: true },
    { str: "  note" },
  ];
  const term = normalize("Café cooperation (x+y)");
  assert.equal(countMatches(runs, term), 1);
  assert.deepEqual(matchLocations(runs, term), [
    [
      [0, 0],
      [2, 11],
    ],
  ]);
  // A query can preserve one hyphen and omit a discretionary one.
  assert.equal(countMatches(runs, "co-operation"), 2);
  assert.equal(countMatches(runs, "cooper- ation"), 1);
  assert.equal(countMatches(runs, "endnote"), 0);
  assert.equal(countMatches(runs, "x.y"), 0);
  const w = fixture("<div></div>");
  const nodes = runs.map(({ str }) => {
    const span = w.document.createElement("span");
    span.textContent = str;
    w.document.body.append(span);
    return span;
  });
  const ranges = textRanges(runs, nodes, term);
  assert.equal(ranges.length, 1);
  assert.equal(ranges[0].toString(), "Café  co-oper-ation (x+y)");
  assert.equal(countMatches([{ str: "a\ufdd0b" }], "a b"), 0);
  // Long input still uses the original literal search path.
  const long = "x".repeat(1025);
  assert.equal(countMatches([{ str: long }, ...runs], long), 1);
  w.close();
});
