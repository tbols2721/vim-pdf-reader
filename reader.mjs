import { normalize, countMatches, textRanges } from "./search.mjs";
import {
  documentKey,
  parsePlace,
  destination,
  outlineList,
  pageLinks,
} from "./navigation.mjs";
import { driveDrop } from "./drive.mjs";
import { AssetReader } from "./assets.mjs";
const $ = (id) => document.getElementById(id);
const root = document.documentElement,
  box = $("pages"),
  stack = $("stack");
let engine,
  task,
  pdf,
  sheets = [],
  zoom = 1,
  watched;
let totalHits = 0,
  pendingHit = null,
  scanning = false;
let queryVersion = 0,
  matchPages = [],
  matchIndex = -1,
  keyword = "",
  lastWidth = 0;

let pending = null,
  requestId = 0,
  rotation = 0,
  fitPage = false,
  navigateId = 0;
let placeKey = null,
  saveTimer,
  toastTimer,
  lastHeight = 0;
function notify(text) {
  clearTimeout(toastTimer);
  $("toast").textContent = text;
  $("toast").hidden = !text;
  if (text)
    toastTimer = setTimeout(() => {
      $("toast").hidden = true;
    }, 2600);
}
function message(text = "") {
  if (pdf) return notify(text);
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
  sheet.page?.cleanup();
  sheet.page = null;
  if (sheet.canvas) {
    sheet.canvas.width = sheet.canvas.height = 0;
    sheet.canvas = null;
  }
  clearPaint(sheet);
  sheet.runs = null;
  sheet.textNodes = null;
  sheet.el.replaceChildren();
  sheet.running = false;
}
function cancelOpen() {
  requestId++;
  pending?.destroy().catch(() => {});
  pending = null;
  $("password").close();
  $("pass").value = "";
  $("unlock").onsubmit = null;
}
function closeFile() {
  cancelOpen();
  retire();
  message();
  notify("");
}
function retire() {
  flushPlace();
  queryVersion++;
  navigateId++;
  clearTimeout(resizing);
  watched?.disconnect();
  watched = null;
  for (const s of sheets) discard(s);
  sheets = [];
  pdf = null;
  stack.replaceChildren();
  if (task) {
    task.destroy().catch(() => {});
    task = null;
  }
  closeSearch();
  nav.reset();
  keydown.reset();
  $("book").close();
  $("outline").replaceChildren();
  $("marks").replaceChildren();
  placeKey = null;
  $("remember").checked = false;
  $("reader").hidden = $("documentName").hidden = true;
  document.body.classList.remove("reading", "focused");
  $("leaveFocus").hidden = true;
  $("start").hidden = false;
  document.title = "Vim PDF Reader";
  $("documentName").textContent = $("sendName").textContent = "";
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
async function loadFile(blob, filename, initialPage = 0) {
  cancelOpen();
  const owner = requestId;
  try {
    const header = await blob.slice(0, 1024).text();
    if (!header.includes("%PDF-"))
      throw Error("Choose a PDF file. This file has no PDF header.");
    if (owner !== requestId) return;
    message("Opening " + filename + " on this device…");
    const [lib, bytes] = await Promise.all([library(), blob.arrayBuffer()]);
    if (owner !== requestId) return;
    pending = lib.getDocument({
      data: new Uint8Array(bytes),
      BinaryDataFactory: AssetReader,
      useWorkerFetch: false,
      useSystemFonts: false,
      enableXfa: false,
      disableWorkerRendering: true,
    });
    pending.onPassword = (update, reason) => {
      if (owner !== requestId) return;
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
    const file = await pending.promise;
    if (owner !== requestId) return;
    const first = await file.getPage(1);
    if (owner !== requestId) return;
    const key = documentKey(file, blob.size);
    if (key && key === placeKey) await flushPlace();
    if (owner !== requestId) return;
    const stored = key
      ? (await chrome.storage.local.get(key).catch(() => ({})))[key]
      : null;
    if (owner !== requestId) return;
    const resume = parsePlace(stored, file.numPages);
    retire();
    notify("");
    message();
    task = pending;
    pending = null;
    $("unlock").onsubmit = null;
    pdf = file;
    placeKey = key;
    $("remember").disabled = !key;
    $("remember").checked = !!resume;

    rotation = resume?.rotation || 0;
    fitPage = !!resume?.fitPage;
    zoom = resume?.zoom || 1;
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
    const initial = first.getViewport({
      scale: 1,
      rotation: (first.rotate + rotation) % 360,
    });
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
    nav.reset(resume?.marks);
    layout(false);
    box.scrollTop = box.scrollLeft = 0;
    box.focus();
    if (initialPage) go(initialPage);
    else if (resume) {
      seek(resume);
      notify("Resumed at page " + resume.page);
    }
    position();
    $("outline").textContent = "Reading outline…";
    file
      .getOutline()
      .then((items) => {
        if (file !== pdf) return;
        if (!items?.length)
          $("outline").textContent = "This PDF has no embedded outline.";
        else $("outline").replaceChildren(outlineList(items, follow));
      })
      .catch(() => {
        if (file === pdf)
          $("outline").textContent = "Could not load this outline.";
      });
  } catch (error) {
    if (owner !== requestId) return;
    cancelOpen();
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
  if (
    box.scrollTop > 0 &&
    box.scrollHeight - box.clientHeight - box.scrollTop <= 1
  )
    return sheets.length;
  const probe = box.scrollTop + Math.min(75, box.clientHeight * 0.25);
  while (lo < hi) {
    const i = (lo + hi + 1) >> 1;
    if (sheets[i].el.offsetTop - stack.offsetTop <= probe) lo = i;
    else hi = i - 1;
  }
  return lo + 1;
}
function place() {
  const n = current(),
    el = sheets[n - 1].el;
  return {
    page: n,
    offset:
      (box.scrollTop - (el.offsetTop - stack.offsetTop)) /
      Math.max(1, el.offsetHeight),
    left: box.scrollLeft,
  };
}
function seek(pos) {
  if (!pdf) return;
  pendingHit = null;
  const el = sheets[pos.page - 1]?.el;
  if (!el) return;
  $("book").close();
  box.focus({ preventScroll: true });
  box.scrollLeft = pos.left || 0;
  box.scrollTop = pos.end
    ? box.scrollHeight
    : Math.max(
        0,
        el.offsetTop -
          stack.offsetTop +
          (pos.offset || 0) * el.offsetHeight -
          (pos.offset ? 0 : 8),
      );
  position();
}
function flushPlace() {
  clearTimeout(saveTimer);
  if (!pdf || !placeKey || !$("remember").checked) return;
  const state = {
    ...place(),
    rotation,
    zoom,
    fitPage,
    marks: Object.fromEntries(nav.marks),
  };
  return chrome.storage.local
    .set({ [placeKey]: state })
    .catch(() => notify("Chrome could not save this reading position."));
}
function queuePlace() {
  clearTimeout(saveTimer);
  if (pdf && placeKey && $("remember").checked)
    saveTimer = setTimeout(flushPlace, 400);
}
const nav = VimPDF.navigation({
  read: place,
  seek,
  size: () => sheets.length,
  notice: notify,
  changed: () => {
    flushPlace();
    if ($("book").open) listMarks();
  },
});
const go = nav.page;
addEventListener("pagehide", flushPlace);
$("remember").onchange = async () => {
  if (!placeKey) return;
  if ($("remember").checked) flushPlace();
  else {
    clearTimeout(saveTimer);
    try {
      await chrome.storage.local.remove(placeKey);
    } catch {
      $("remember").checked = true;
      $("saveInfo").textContent = "Could not remove this saved place.";
    }
  }
};
chrome.storage.onChanged.addListener((changes, area) => {
  if (
    area === "local" &&
    placeKey &&
    changes[placeKey] &&
    !changes[placeKey].newValue
  ) {
    clearTimeout(saveTimer);
    $("remember").checked = false;
  }
});
function listMarks() {
  $("marks").replaceChildren();
  for (const [letter, point] of [...nav.marks].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    const pair = document.createElement("div");
    pair.className = "markPair";
    const jump = document.createElement("button");
    jump.textContent = letter + " · p. " + point.page;
    jump.onclick = () => nav.recall(letter);
    const del = document.createElement("button");
    del.textContent = "×";
    del.setAttribute("aria-label", "Remove mark " + letter);
    del.onclick = () => nav.remove(letter);
    pair.append(jump, del);
    $("marks").append(pair);
  }
  $("addMark").disabled = nav.marks.size >= 26;
}
function showBook() {
  listMarks();
  $("book").showModal();
}
$("places").onclick = showBook;
$("addMark").onclick = () => {
  const name = Array.from("abcdefghijklmnopqrstuvwxyz").find(
    (k) => !nav.marks.has(k),
  );
  if (name) nav.mark(name);
};
async function follow(dest) {
  const file = pdf,
    id = ++navigateId;
  try {
    const target = await destination(file, dest, rotation);
    if (pdf !== file || id !== navigateId) return;
    if (target) nav.jump(target);
    else notify("This PDF link has no page destination.");
  } catch {
    if (file === pdf) notify("Could not open this PDF destination.");
  }
}
function position() {
  if (!pdf) return;
  queuePlace();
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
  lastHeight = box.clientHeight;
  const width = Math.max(
    120,
    Math.floor((lastWidth - (innerWidth <= 680 ? 20 : 40)) * zoom),
  );
  $("fit").textContent = zoom === 1 ? "Width" : Math.round(100 * zoom) + "%";
  $("fullPage").setAttribute("aria-pressed", String(fitPage));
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
    s.width = fitPage
      ? Math.min(width, Math.max(72, Math.floor((lastHeight - 34) / s.ratio)))
      : width;
    s.el.style.width = s.width + "px";
    s.el.style.height = Math.ceil(s.width * s.ratio) + "px";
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
    s.page = page;
    const angle = (page.rotate + rotation) % 360;
    const unit = page.getViewport({ scale: 1, rotation: angle });
    s.ratio = unit.height / unit.width;
    if (fitPage) {
      s.width = Math.min(
        Math.max(120, lastWidth - (innerWidth <= 680 ? 20 : 40)),
        Math.max(72, Math.floor((lastHeight - 34) / s.ratio)),
      );
      s.el.style.width = s.width + "px";
    }
    const vp = page.getViewport({
      scale: s.width / unit.width,
      rotation: angle,
    });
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
    page
      .getAnnotations({ intent: "display" })
      .then((items) => {
        if (s.id !== id || !items.length) return;
        s.el.append(pageLinks(items, vp, follow));
      })
      .catch(() => {});

    const data = await page.getTextContent();
    if (s.id !== id) return;
    s.runs = data.items.filter((t) => typeof t.str === "string");
    s.layer = new engine.TextLayer({
      textContentSource: data,
      container: text,
      viewport: vp,
    });
    await s.layer.render();
    if (s.id === id) {
      s.textNodes = s.layer.textDivs;
      s.layer = null;
      highlight(s);
    }
  } catch (err) {
    if (s.id !== id || err.name === "RenderingCancelledException") return;
    if (!s.canvas?.isConnected)
      s.el.textContent = "Could not display page " + s.num + ".";
  }
}
const paint = globalThis.CSS?.highlights;
const allHits = paint ? new Highlight() : null;
const activeHit = paint ? new Highlight() : null;
if (paint) {
  activeHit.priority = 2;
  paint.set("vpr-hits", allHits);
  paint.set("vpr-current", activeHit);
}
function clearPaint(sheet) {
  for (const range of sheet.ranges || []) {
    if (!range) continue;
    allHits?.delete(range);
    activeHit?.delete(range);
    if (!paint)
      range.startContainer.parentElement?.classList.remove("hit", "activeHit");
  }
  sheet.ranges = null;
}
function selectedHit() {
  if (matchIndex < 0) return null;
  let lo = 0,
    hi = matchPages.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (matchPages[mid].first <= matchIndex) lo = mid;
    else hi = mid - 1;
  }
  const part = matchPages[lo];
  return part ? { page: part.page, index: matchIndex - part.first } : null;
}
function focusHit(s) {
  const hit = selectedHit();
  if (!hit || hit.page !== s.num) return;
  const range = s.ranges?.[hit.index];
  if (!range) return;
  activeHit?.clear();
  if (paint) activeHit.add(range);
  else range.startContainer.parentElement?.classList.add("activeHit");
  if (pendingHit === matchIndex) {
    pendingHit = null;
    const rect = range.getBoundingClientRect?.(),
      view = box.getBoundingClientRect();
    if (rect?.height > 0) {
      box.scrollTop += rect.top - view.top - box.clientHeight * 0.33;
      if (rect.left < view.left || rect.right > view.right)
        box.scrollLeft += rect.left - view.left - 24;
    }
  }
}
function highlight(s) {
  clearPaint(s);
  if (!keyword || !s.textNodes || !s.runs) return;
  s.ranges = textRanges(s.runs, s.textNodes, keyword);
  for (const range of s.ranges) {
    if (!range) continue;
    if (paint) allHits.add(range);
    else range.startContainer.parentElement?.classList.add("hit");
  }
  focusHit(s);
}
function changeZoom(next) {
  const z = Math.max(0.4, Math.min(4, Math.round(next * 100) / 100));
  if (zoom === z && !fitPage) return;
  fitPage = false;
  zoom = z;
  layout();
}
let resizing;
new ResizeObserver(() => {
  clearTimeout(resizing);
  if (
    pdf &&
    (Math.abs(box.clientWidth - lastWidth) > 4 ||
      (fitPage && Math.abs(box.clientHeight - lastHeight) > 4))
  )
    resizing = setTimeout(() => layout(), 100);
}).observe(box);
box.addEventListener("scroll", position, { passive: true });
for (const event of ["wheel", "pointerdown", "touchstart"])
  box.addEventListener(
    event,
    () => {
      pendingHit = null;
    },
    { passive: true },
  );
function findText() {
  $("search").hidden = false;
  $("query").focus();
  $("query").select();
}
function resetMatches() {
  queryVersion++;
  scanning = false;
  totalHits = 0;
  pendingHit = null;
  keyword = "";
  matchPages = [];
  matchIndex = -1;
  for (const s of sheets) if (s.ranges) clearPaint(s);
  allHits?.clear();
  activeHit?.clear();
  $("result").textContent = "";
}
function closeSearch() {
  resetMatches();
  $("query").value = "";
  $("search").hidden = true;
  if (pdf) box.focus({ preventScroll: true });
}
function progressLabel() {
  $("result").textContent = totalHits
    ? matchIndex +
      1 +
      " / " +
      totalHits +
      (totalHits === 1 ? " match" : " matches") +
      (scanning ? "…" : "")
    : scanning
      ? "Searching…"
      : "No matches";
}
function selectMatch(index) {
  if (!totalHits) return;
  if (!paint) stack.querySelector(".activeHit")?.classList.remove("activeHit");
  activeHit?.clear();
  matchIndex = (index + totalHits) % totalHits;
  const hit = selectedHit();
  go(hit.page);
  pendingHit = matchIndex;
  focusHit(sheets[hit.page - 1]);
  progressLabel();
}
function nextResult(step) {
  if (!totalHits) {
    findText();
    return;
  }
  selectMatch(matchIndex + step);
}
async function search(step = 1) {
  const word = normalize($("query").value).trim();
  if (!word) {
    closeSearch();
    return;
  }
  if (word === keyword && (scanning || totalHits)) {
    if (totalHits) nextResult(step);
    return;
  }
  resetMatches();
  keyword = word;
  const version = queryVersion;
  for (const s of sheets) if (s.running) highlight(s);
  const file = pdf;
  scanning = true;
  progressLabel();
  let textFound = false,
    unavailable = 0;
  for (let page = 1; page <= file.numPages; page++) {
    if (version !== queryVersion) return;
    let runs = sheets[page - 1].runs;
    if (!runs) {
      try {
        const raw = await (await file.getPage(page)).getTextContent();
        runs = raw.items.filter((r) => typeof r.str === "string");
      } catch {
        unavailable++;
        continue;
      }
    }
    if (version !== queryVersion) return;
    if (runs.some((r) => r.str.trim())) textFound = true;
    const count = countMatches(runs, word);
    if (count) {
      matchPages.push({ page, first: totalHits });
      totalHits += count;
      if (matchIndex < 0 && step > 0) selectMatch(0);
      else if (matchIndex >= 0) progressLabel();
    }
    if (page % 16 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
  }
  if (version !== queryVersion) return;
  scanning = false;
  if (totalHits && matchIndex < 0) selectMatch(totalHits - 1);
  progressLabel();
  if (!textFound && !unavailable) $("result").textContent = "No text layer";
  if (unavailable)
    notify("Search skipped " + unavailable + " unreadable page(s).");
}
$("query").oninput = resetMatches;
function togglePage() {
  fitPage = !fitPage;
  zoom = 1;
  layout();
}
function rotate(amount) {
  rotation = (rotation + amount + 360) % 360;
  for (const s of sheets) s.ratio = 1 / s.ratio;
  layout();
  notify(rotation + "°");
}
function focusMode() {
  $("leaveFocus").hidden = !document.body.classList.toggle("focused");
  box.focus({ preventScroll: true });
  if (fitPage) layout();
}
function dismiss() {
  if (!$("search").hidden) closeSearch();
  else if (!$("leaveFocus").hidden) focusMode();
}
$("rotate").onclick = () => rotate(90);
$("fullPage").onclick = togglePage;
$("focus").onclick = $("leaveFocus").onclick = focusMode;
function move(delta) {
  go(current() + delta);
}
function help() {
  $("shortcuts").showModal();
}
function choose() {
  $("file").click();
}
$("password").oncancel = $("cancel").onclick = () => {
  cancelOpen();
  message();
};
$("help").onclick = help;
$("choose").onclick = choose;
$("demo").onclick = async () => {
  cancelOpen();
  const id = requestId;
  try {
    const response = await fetch(chrome.runtime.getURL("practice.pdf"));
    if (!response.ok) throw Error();
    const sample = await response.blob();
    if (id === requestId) await loadFile(sample, "Practice.pdf");
  } catch {
    if (id === requestId)
      message(
        "Could not load the sample. Check that practice.pdf is in the extension folder.",
      );
  }
};
async function placeKeys() {
  const area = chrome.storage.local;
  const keys = area.getKeys
    ? await area.getKeys()
    : Object.keys(await area.get(null));
  return keys.filter((k) => k.startsWith("place:"));
}
async function savedCount() {
  const count = (await placeKeys()).length;
  $("savedCount").textContent =
    count === 0
      ? "No PDFs have a saved place on this device."
      : count === 1
        ? "One PDF has a saved place on this device."
        : count + " PDFs have saved places on this device.";
  $("forget").hidden = !count;
}
$("prefs").ontoggle = async () => {
  if (!$("prefs").open) return;
  const commands = await chrome.commands.getAll();
  const binding = (name) =>
    commands.find((c) => c.name === name)?.shortcut || "Unassigned";
  $("bindings").textContent =
    "Open current PDF  ·  " +
    binding("_execute_action") +
    "     /     Files and settings  ·  " +
    binding("open-library");
  await savedCount();
};
$("forget").onclick = () => $("confirmClear").showModal();
$("clearPlaces").onclick = async () => {
  try {
    const keys = await placeKeys();
    if (keys.length) await chrome.storage.local.remove(keys);
    await savedCount();
  } catch {
    message("Could not clear all saved places. Try again.");
  }
};
$("home").onclick = $("back").onclick = closeFile;
$("file").onchange = () => {
  const f = $("file").files[0];
  if (f) loadFile(f, f.name);
  $("file").value = "";
};
$("prev").onclick = () => move(-1);
$("next").onclick = () => move(1);
function finishPageEdit(cancel = false) {
  const input = $("page");
  const target = input.valueAsNumber;
  // Restore the last valid value before focus changes can fire "change".
  input.value = String(current());
  if (!cancel && Number.isFinite(target) && target !== current()) go(target);
  else box.focus({ preventScroll: true });
}
$("page").onchange = () => finishPageEdit();
$("page").onkeydown = (e) => {
  if (e.key !== "Enter" && e.key !== "Escape") return;
  e.preventDefault();
  e.stopPropagation();
  finishPageEdit(e.key === "Escape");
};
$("minus").onclick = () => changeZoom(zoom / 1.2);
$("plus").onclick = () => changeZoom(zoom * 1.2);
$("fit").onclick = () => changeZoom(1);
$("original").onclick = theme.original;
$("find").onclick = findText;
$("closeFind").onclick = closeSearch;
$("findPrev").onclick = () => search(-1);
$("findNext").onclick = () => search();
$("query").onkeydown = (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    if (e.shiftKey) search(-1);
    else search();
  }
  if (e.key === "Escape") closeSearch();
};
$("saveDrive").onclick = () => $("driveHelp").showModal();
$("myDrive").onclick = $("toDrive").onclick = driveDrop;

const keydown = VimPDF.keyboard(
  () => (pdf ? box : null),
  {
    t: theme.cycle,
    p: theme.original,
    "?": help,
    "/": findText,
    n: () => nextResult(1),
    N: () => nextResult(-1),
    "+": () => changeZoom(zoom * 1.2),
    "=": () => changeZoom(zoom * 1.2),
    "-": () => changeZoom(zoom / 1.2),
    0: () => changeZoom(1),
    o: choose,
    b: showBook,
    r: () => rotate(90),
    R: () => rotate(-90),
    f: togglePage,
    F: focusMode,
    Escape: dismiss,
  },
  nav,
);
addEventListener("keydown", (e) => {
  if (document.querySelector("dialog[open]")) return keydown.reset();
  if (
    pdf &&
    (e.ctrlKey || e.metaKey) &&
    !e.altKey &&
    !e.shiftKey &&
    !e.isComposing &&
    !e.defaultPrevented &&
    e.key === "f"
  ) {
    e.preventDefault();
    keydown.reset();
    findText();
    return;
  }
  if (VimPDF.typing(e)) return keydown.reset();
  if (pdf) {
    if (["j", "k", "d", "u", " ", "h", "l"].includes(e.key)) pendingHit = null;
    return keydown(e);
  }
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
  if (files.length > 1) return message("Drop one PDF at a time.");
  const link = e.dataTransfer
    .getData("text/uri-list")
    .split(/\r?\n/)
    .find((s) => s && !s.startsWith("#"));
  if (link) {
    if (pdf) {
      if (!["web", "drive", "viewer"].includes(PdfRoutes.inspect(link).kind))
        return notify("Drop a PDF or open the link in a new tab.");
      const pointer = crypto.randomUUID();
      chrome.storage.session
        .set({ [pointer]: { value: link, created: Date.now() } })
        .then(() =>
          chrome.tabs.create({
            url: chrome.runtime.getURL("reader.html#" + pointer),
          }),
        )
        .catch(() => notify("Could not open a new tab for this link."));
      return;
    }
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
        info.page,
      );
    } catch {
      message(
        "Drop the local file here, or enable Allow access to file URLs in the extension’s Chrome settings.",
      );
    }
  } else if (["web", "drive", "viewer"].includes(info.kind)) {
    $("address").value = info.url;
    $("address").focus();
  }
}
init().catch((e) => message("Could not read the previous tab. " + e.message));
