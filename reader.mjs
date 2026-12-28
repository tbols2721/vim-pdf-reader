import { driveDrop } from "./drive.mjs";
import { AssetReader } from "./assets.mjs";
const $ = (id) => document.getElementById(id);
const root = document.documentElement,
  box = $("pages"),
  stack = $("stack");
let engine,
  task,
  pdf,
  token = 0,
  sheets = [],
  zoom = 1,
  watched;
let queryVersion = 0,
  matchPages = [],
  matchIndex = -1,
  keyword = "",
  lastWidth = 0;

function message(text = "") {
  $("notice").textContent = text;
  $("notice").hidden = !text;
}
const theme = VimPDF.appearance((s) => {
  root.dataset.mode = s.resolved;
  root.style.setProperty("--paper", s.filter);
  root.style.setProperty("--ink", s.ink);
  $("mode").value = s.mode;
  $("ink").value = s.ink;
  $("ink").hidden = s.mode !== "electric";
  $("original").textContent = s.peek ? "Restore" : "Original";
  $("original").setAttribute("aria-pressed", String(s.peek));
});
VimPDF.controls($("mode"), $("ink"), theme);

function discard(sheet) {
  sheet.id++;
  sheet.render?.cancel();
  sheet.layer?.cancel();
  sheet.render = sheet.layer = null;
  if (sheet.canvas) {
    sheet.canvas.width = sheet.canvas.height = 0;
    sheet.canvas = null;
  }
  sheet.el.replaceChildren();
  sheet.running = false;
}
function closeFile() {
  token++;
  queryVersion++;
  watched?.disconnect();
  for (const s of sheets) discard(s);
  sheets = [];
  pdf = null;
  stack.replaceChildren();
  if (task) {
    task.destroy().catch(() => {});
    task = null;
  }
  closeSearch();
  $("password").close();
  $("pass").value = "";
  $("reader").hidden = $("documentName").hidden = true;
  document.body.classList.remove("reading");
  $("start").hidden = false;
  document.title = "Vim PDF Reader";
  $("documentName").textContent = "";
  $("sendName").textContent = "";
  message();
}
async function library() {
  if (!engine) {
    engine = await import("./vendor/pdf.min.mjs");
    engine.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL(
      "vendor/pdf.worker.min.mjs",
    );
  }
  return engine;
}
async function loadFile(blob, filename) {
  closeFile();
  const owner = token;
  try {
    const header = await blob.slice(0, 1024).text();
    if (!header.includes("%PDF-"))
      throw Error("Choose a PDF file. This file has no PDF header.");
    if (owner !== token) return;
    message("Opening " + filename + " on this device…");
    const [lib, bytes] = await Promise.all([library(), blob.arrayBuffer()]);
    if (owner !== token) return;
    task = lib.getDocument({
      data: new Uint8Array(bytes),
      BinaryDataFactory: AssetReader,
      useWorkerFetch: false,
      useSystemFonts: false,
      enableXfa: false,
      disableWorkerRendering: true,
    });
    task.onPassword = (update, reason) => {
      if (owner !== token) return;
      $("why").textContent =
        reason === 2
          ? "Incorrect password. Try again."
          : "Unlock this file on your device.";
      $("pass").value = "";
      $("password").showModal();
      $("pass").focus();
      $("unlock").onsubmit = (e) => {
        e.preventDefault();
        const pw = $("pass").value;
        $("pass").value = "";
        $("password").close();
        update(pw);
      };
    };
    const file = await task.promise;
    if (owner !== token) return;
    const first = await file.getPage(1);
    if (owner !== token) return;
    pdf = file;
    zoom = 1;
    lastWidth = 0;
    document.title = filename + " · Vim PDF Reader";
    $("documentName").textContent = filename;
    $("sendName").textContent = filename;
    $("page").max = String(pdf.numPages);
    $("page").value = "1";
    $("total").textContent = "/ " + pdf.numPages;
    $("start").hidden = true;
    document.body.classList.add("reading");
    $("reader").hidden = $("documentName").hidden = false;
    const initial = first.getViewport({ scale: 1 });
    const fragment = document.createDocumentFragment();
    for (let i = 1; i <= pdf.numPages; i++) {
      const el = document.createElement("div");
      el.className = "sheet";
      el.dataset.index = i - 1;
      el.setAttribute("role", "group");
      el.setAttribute("aria-label", "Page " + i);
      fragment.appendChild(el);
      sheets.push({ el, num: i, id: 0, ratio: initial.height / initial.width });
    }
    stack.append(fragment);
    layout(false);
    box.scrollTop = box.scrollLeft = 0;
    box.focus();
    position();
  } catch (error) {
    if (owner !== token) return;
    closeFile();
    message(
      "Could not open " +
        filename +
        ". " +
        (error.message || "Check the file and try again."),
    );
  }
}
function current() {
  let lo = 0,
    hi = sheets.length - 1;
  const probe = box.scrollTop + box.clientHeight * 0.35;
  while (lo < hi) {
    const i = (lo + hi + 1) >> 1;
    if (sheets[i].el.offsetTop - stack.offsetTop <= probe) lo = i;
    else hi = i - 1;
  }
  return lo + 1;
}
function go(n) {
  const s =
    sheets[Math.min(sheets.length, Math.max(1, Math.round(n) || 1)) - 1];
  if (!s) return;
  box.scrollTop = s.el.offsetTop - stack.offsetTop - 8;
  box.focus({ preventScroll: true });
  position();
}
function position() {
  if (!pdf) return;
  if (document.activeElement !== $("page")) $("page").value = current();
  $("progress").style.width =
    (100 * (box.scrollTop + box.clientHeight)) / box.scrollHeight + "%";
}
function layout(keep = true) {
  if (!pdf) return;
  const anchor = keep ? sheets[current() - 1] : null;
  const offset = anchor
    ? (box.scrollTop - (anchor.el.offsetTop - stack.offsetTop)) /
      Math.max(1, anchor.el.offsetHeight)
    : 0;
  watched?.disconnect();
  lastWidth = box.clientWidth;
  const width = Math.max(
    120,
    Math.floor(
      Math.min(1060, lastWidth - (innerWidth <= 680 ? 20 : 40)) * zoom,
    ),
  );
  $("fit").textContent = zoom === 1 ? "Fit" : Math.round(100 * zoom) + "%";
  const instance = new IntersectionObserver(
    (list) => {
      if (watched !== instance) return;
      for (const entry of list) {
        const s = sheets[Number(entry.target.dataset.index)];
        if (!s || entry.target !== s.el) continue;
        if (entry.isIntersecting) draw(s);
        else if (s.running) discard(s);
      }
    },
    { root: box, rootMargin: "110% 0px" },
  );
  watched = instance;
  for (const s of sheets) {
    if (s.running) discard(s);
    s.width = width;
    s.el.style.width = width + "px";
    s.el.style.height = Math.ceil(width * s.ratio) + "px";
    instance.observe(s.el);
  }
  if (anchor)
    box.scrollTop =
      anchor.el.offsetTop - stack.offsetTop + offset * anchor.el.offsetHeight;
  position();
}
async function draw(s) {
  if (s.running) return;
  s.running = true;
  const id = ++s.id;
  try {
    const page = await pdf.getPage(s.num);
    if (s.id !== id) return;
    const unit = page.getViewport({ scale: 1 }),
      scale = s.width / unit.width;
    const vp = page.getViewport({ scale });
    s.ratio = vp.height / vp.width;
    const oldHeight = s.el.offsetHeight;
    const above = s.el.offsetTop - stack.offsetTop + oldHeight < box.scrollTop;
    s.el.style.height = Math.ceil(vp.height) + "px";
    if (above) box.scrollTop += s.el.offsetHeight - oldHeight;
    const pixels = Math.min(
      devicePixelRatio || 1,
      2.5,
      Math.sqrt(12000000 / (vp.width * vp.height)),
      16384 / Math.max(vp.width, vp.height),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(vp.width * pixels);
    canvas.height = Math.ceil(vp.height * pixels);
    s.canvas = canvas;
    s.render = page.render({
      canvas,
      viewport: vp,
      transform: [pixels, 0, 0, pixels, 0, 0],
      background: "white",
    });
    await s.render.promise;
    if (s.id !== id) return;
    s.render = null;
    const text = document.createElement("div");
    text.className = "textLayer";
    text.style.setProperty(
      "--total-scale-factor",
      String(vp.scale * vp.userUnit),
    );
    text.style.setProperty("--scale-factor", String(vp.scale));
    text.style.setProperty("--user-unit", String(vp.userUnit));
    s.el.replaceChildren(canvas, text);
    s.layer = new engine.TextLayer({
      textContentSource: page.streamTextContent(),
      container: text,
      viewport: vp,
    });
    await s.layer.render();
    if (s.id === id) {
      s.layer = null;
      highlight(s);
    }
  } catch (err) {
    if (s.id !== id || err.name === "RenderingCancelledException") return;
    if (!s.canvas?.isConnected)
      s.el.textContent = "Could not display page " + s.num + ".";
  }
}
function highlight(s) {
  for (const el of s.el.querySelectorAll(".textLayer span")) {
    el.classList.toggle(
      "hit",
      Boolean(keyword) && el.textContent.toLowerCase().includes(keyword),
    );
  }
}
function changeZoom(next) {
  const z = Math.max(0.4, Math.min(4, Math.round(next * 100) / 100));
  if (zoom === z) return;
  zoom = z;
  layout();
}
let resizing;
new ResizeObserver(() => {
  clearTimeout(resizing);
  if (pdf && Math.abs(box.clientWidth - lastWidth) > 24)
    resizing = setTimeout(() => layout(), 100);
}).observe(box);
box.addEventListener("scroll", position, { passive: true });
function findText() {
  $("search").hidden = false;
  $("query").focus();
  $("query").select();
}
function closeSearch() {
  queryVersion++;
  keyword = "";
  matchPages = [];
  matchIndex = -1;
  $("query").value = "";
  $("search").hidden = true;
  $("result").textContent = "";
  for (const el of stack.querySelectorAll(".hit")) el.classList.remove("hit");
  if (pdf) box.focus();
}
function progressLabel() {
  $("result").textContent = matchPages.length
    ? matchIndex + 1 + " / " + matchPages.length + " pages"
    : "No matches";
}
function nextResult(step) {
  if (!matchPages.length) {
    findText();
    return;
  }
  matchIndex = (matchIndex + step + matchPages.length) % matchPages.length;
  go(matchPages[matchIndex]);
  progressLabel();
}
async function search() {
  const word = $("query").value.toLowerCase().trim();
  if (!word) {
    closeSearch();
    return;
  }
  if (word === keyword && matchPages.length) {
    nextResult(1);
    return;
  }
  keyword = word;
  matchPages = [];
  matchIndex = -1;
  const version = ++queryVersion;
  for (const s of sheets) if (s.running) highlight(s);
  const file = pdf;
  $("result").textContent = "Searching…";
  for (let n = 1; n <= file.numPages; n++) {
    if (version !== queryVersion) return;
    let contents;
    try {
      contents = await (await file.getPage(n)).getTextContent();
    } catch {
      continue;
    }
    if (version !== queryVersion) return;
    const body = contents.items
      .map((i) => i.str || "")
      .join(" ")
      .replace(/\s+/g, " ")
      .toLowerCase();
    if (body.includes(word)) {
      matchPages.push(n);
      if (matchIndex < 0) {
        matchIndex = 0;
        go(n);
      }
      progressLabel();
    }
  }
  if (version === queryVersion) progressLabel();
}
function move(delta) {
  go(current() + delta);
}
function help() {
  $("shortcuts").showModal();
}
function choose() {
  $("file").click();
}
$("password").oncancel = closeFile;
$("cancel").onclick = closeFile;
$("help").onclick = help;
$("choose").onclick = choose;
$("home").onclick = $("back").onclick = closeFile;
$("file").onchange = () => {
  const f = $("file").files[0];
  if (f) loadFile(f, f.name);
  $("file").value = "";
};
$("prev").onclick = () => move(-1);
$("next").onclick = () => move(1);
$("page").onchange = () => go($("page").valueAsNumber);
$("page").onkeydown = (e) => {
  if (e.key === "Enter") go($("page").valueAsNumber);
  if (e.key === "Escape") {
    box.focus();
    position();
  }
};
$("minus").onclick = () => changeZoom(zoom / 1.2);
$("plus").onclick = () => changeZoom(zoom * 1.2);
$("fit").onclick = () => changeZoom(1);
$("original").onclick = theme.original;
$("find").onclick = findText;
$("closeFind").onclick = closeSearch;
$("findPrev").onclick = () => nextResult(-1);
$("findNext").onclick = () => search();
$("query").onkeydown = (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    if (e.shiftKey) nextResult(-1);
    else search();
  }
  if (e.key === "Escape") closeSearch();
};
$("saveDrive").onclick = () => $("driveHelp").showModal();
$("myDrive").onclick = $("toDrive").onclick = driveDrop;

const keydown = VimPDF.keyboard(() => (pdf ? box : null), {
  t: theme.cycle,
  p: theme.original,
  "?": help,
  "/": findText,
  n: () => nextResult(1),
  N: () => nextResult(-1),
  "[": () => move(-1),
  "]": () => move(1),
  "+": () => changeZoom(zoom * 1.2),
  "=": () => changeZoom(zoom * 1.2),
  "-": () => changeZoom(zoom / 1.2),
  0: () => changeZoom(1),
  o: choose,
  Escape: closeSearch,
});
addEventListener("keydown", (e) => {
  if (document.querySelector("dialog[open]") || VimPDF.typing(e)) return;
  if (pdf) return keydown(e);
  if (e.key === "t") theme.cycle();
  if (e.key === "?") help();
  if (e.key === "o") choose();
});
addEventListener("dragover", (e) => {
  if (
    !e.dataTransfer.types.includes("Files") &&
    !e.dataTransfer.types.includes("text/uri-list")
  )
    return;
  e.preventDefault();
  e.dataTransfer.dropEffect = "copy";
  $("drag").hidden = false;
});
addEventListener("dragleave", (e) => {
  if (!e.relatedTarget) $("drag").hidden = true;
});
addEventListener("drop", (e) => {
  e.preventDefault();
  $("drag").hidden = true;
  if (document.querySelector("dialog[open]")) return;
  const files = e.dataTransfer.files;
  if (files.length === 1) return loadFile(files[0], files[0].name);
  const link = e.dataTransfer
    .getData("text/uri-list")
    .split(/\r?\n/)
    .find((s) => s && !s.startsWith("#"));
  closeFile();
  if (files.length > 1) message("Drop one PDF at a time.");
  else if (link) {
    $("address").value = link;
    $("address").focus();
    message("Check that this link is public before opening it in Google.");
  } else message("Choose a PDF from your computer.");
});
$("paste").onsubmit = (e) => {
  e.preventDefault();
  const destination = PdfRoutes.inspect($("address").value.trim());
  if (
    destination.kind === "web" ||
    destination.kind === "drive" ||
    destination.kind === "viewer"
  ) {
    location.assign(PdfRoutes.viewer(destination));
  } else
    message(
      "Use a public PDF address or a Google Drive file link. Open private files with Choose a PDF.",
    );
};

async function showSites(context) {
  const { sites = [] } = await chrome.storage.local.get("sites");
  $("count").textContent = sites.length ? "(" + sites.length + ")" : "";
  $("sites").replaceChildren();
  for (const site of sites) {
    const row = document.createElement("div");
    row.className = "siterow";
    const name = document.createElement("span");
    name.textContent = site.pattern.slice(0, -2);
    const remove = document.createElement("button");
    remove.textContent = "Remove";
    remove.onclick = async () => {
      await chrome.scripting
        .unregisterContentScripts({ ids: [site.id] })
        .catch(() => {});
      const current = await chrome.storage.local.get("sites");
      await chrome.storage.local.set({
        sites: (current.sites || []).filter((s) => s.id !== site.id),
      });
      await chrome.permissions
        .remove({ origins: [site.pattern] })
        .catch(() => {});
      showSites(context);
    };
    row.append(name, remove);
    $("sites").append(row);
  }
  const available =
    context?.site && !sites.some((s) => s.pattern === context.site);
  $("sitePicker").hidden = !available;
  $("instructions").hidden = !!available;
  if (!available) return;
  $("siteName").textContent =
    "Open public PDF links on " +
    context.site.slice(0, -2) +
    " in Google Viewer.";
  $("allowSite").onclick = async () => {
    const pattern = context.site,
      id = "site-" + crypto.randomUUID();
    try {
      const given = await chrome.permissions.request({ origins: [pattern] });
      if (!given) {
        message(
          "Site permission declined. Right-click a link to open it manually.",
        );
        return;
      }
      const files = ["routes.js", "links.js"];
      await chrome.scripting.registerContentScripts([
        { id, matches: [pattern], js: files, runAt: "document_start" },
      ]);
      const { sites: existing = [] } = await chrome.storage.local.get("sites");
      await chrome.storage.local.set({ sites: [...existing, { pattern, id }] });
      const tab = await chrome.tabs.get(context.tab).catch(() => null);
      if (PdfRoutes.inspect(tab?.url).pattern === pattern)
        await chrome.scripting
          .executeScript({ target: { tabId: context.tab }, files })
          .catch(() => {});
      message("Site enabled. Reload existing tabs on this site if needed.");
      showSites(context);
    } catch (err) {
      message("Could not enable this site. " + err.message);
    }
  };
}
async function init() {
  const key = location.hash.slice(1);
  history.replaceState(null, "", location.pathname);
  const context = key ? (await chrome.storage.session.get(key))[key] : null;
  if (key) await chrome.storage.session.remove(key);
  await showSites(context);
  if (context?.alert) message(context.alert);
  if (!context?.value) return;
  const info = PdfRoutes.inspect(context.value);
  if (info.kind === "file") {
    try {
      if (!(await chrome.extension.isAllowedFileSchemeAccess()))
        throw Error("Access disabled");
      const response = await fetch(info.url);
      if (!response.ok) throw Error("Unreadable file");
      await loadFile(
        await response.blob(),
        decodeURIComponent(new URL(info.url).pathname.split("/").pop()),
      );
    } catch {
      message(
        "Drop the local file here, or enable Allow access to file URLs in the extension’s Chrome settings.",
      );
    }
  } else if (info.kind === "web") {
    $("address").value = info.url;
    $("address").focus();
  }
}
init().catch((e) => message("Could not read the previous tab. " + e.message));
