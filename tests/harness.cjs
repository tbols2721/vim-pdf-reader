const { readFileSync } = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const { JSDOM } = require("jsdom");
const root = process.env.READER_ROOT
  ? path.resolve(process.env.READER_ROOT)
  : path.resolve(__dirname, "..");
const read = (f) => readFileSync(path.join(root, f), "utf8");
function fixture(html, url = "https://docs.google.com/gview?url=example") {
  const dom = new JSDOM(html, {
    url,
    pretendToBeVisual: true,
    runScripts: "outside-only",
  });
  const w = dom.window;
  w.matchMedia = () => ({ matches: false, addEventListener() {} });
  w.chrome = mock();
  w.eval(read("core.js"));
  w.eval(read("routes.js"));
  return w;
}
function mock() {
  const events = {},
    opened = [],
    prefs = {};
  const event = (name) => ({
    addListener: (f) => {
      events[name] = f;
    },
  });
  const area = () => ({
    get: async (k) => (k === null ? { ...prefs } : { [k]: prefs[k] }),
    set: async (entries) => Object.assign(prefs, structuredClone(entries)),
    remove: async (k) => {
      for (const name of [k].flat()) delete prefs[name];
    },
  });
  return {
    runtime: {
      id: "fake",
      onInstalled: event("install"),
      getURL: (p) => "chrome-extension://fake/" + p,
    },
    tabs: {
      create: async (t) => {
        opened.push(t);
        return t;
      },
    },
    permissions: { onRemoved: event("revoked") },
    action: { onClicked: event("action") },
    contextMenus: { onClicked: event("menu") },
    commands: {
      onCommand: event("cmd"),
      getAll: async () => [{ name: "open-library", shortcut: "Alt+Shift+O" }],
    },
    storage: { session: area(), local: area(), onChanged: event("changed") },
    events,
    opened,
    prefs,
  };
}
const evaluate = (f, obj = {}) => {
  const ctx = vm.createContext({
    URL,
    URLSearchParams,
    crypto,
    console,
    ...obj,
  });
  vm.runInContext(read(f), ctx);
  return ctx;
};
module.exports = { fixture, read, evaluate, mock, root };
