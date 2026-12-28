// One-shot assistance in a My Drive tab opened by the reader.
// Drive alone handles the user's real drop. Never read or replay file bytes.
(() => {
  if (
    location.origin !== "https://drive.google.com" ||
    !/^\/drive\/(u\/\d+\/)?my-drive\/?$/.test(location.pathname) ||
    document.getElementById("vpr-drop-guide")
  )
    return;
  const ctrl = new AbortController();
  const guide = document.createElement("div");
  guide.id = "vpr-drop-guide";
  const panel = guide.attachShadow({ mode: "closed" });
  const box = document.createElement("div");
  box.style.cssText =
    "position:fixed;max-width:min(480px,84vw);box-sizing:border-box;left:50%;transform:translateX(-50%);bottom:24px;z-index:2147483646;display:flex;gap:16px;align-items:center;border:1px solid #31685f;box-shadow:0 4px 24px #0003;padding:13px 18px;border-radius:14px;color:#f2fff9;background:#0c2424;font:14px/1.5 system-ui;pointer-events:none";
  const text = document.createElement("div"),
    close = document.createElement("button");
  const label = document.createElement("strong"),
    hint = document.createElement("div");
  label.textContent = "Drop one PDF into My Drive";
  label.style.color = "#78edc1";
  hint.textContent =
    "Check your Google account first. Drop on empty space to upload here. Drive handles any name conflicts.";
  close.textContent = "×";
  close.setAttribute("aria-label", "Dismiss PDF guide");
  close.style.cssText =
    "background:transparent;border:0;color:inherit;font-size:20px;cursor:pointer;pointer-events:auto;";
  text.append(label, hint);
  box.append(text, close);
  panel.append(box);
  document.body.append(guide);
  let timer, watch, probe, scrollCheck;
  const original = location.pathname;
  function done() {
    clearTimeout(timer);
    clearTimeout(probe);
    clearInterval(scrollCheck);
    ctrl.abort();
    watch?.disconnect();
    guide.remove();
  }
  function status(message) {
    label.textContent = message;
    hint.textContent = "Double-click the PDF when the upload finishes.";
    watch?.disconnect();
    clearTimeout(timer);
    timer = setTimeout(done, 12000);
  }
  function matching(name) {
    // Limit matching to the visible file list. Never open a pre-existing same-name row.
    return Array.from(
      document.querySelectorAll(
        "[role=gridcell] strong, [role=gridcell] [title]",
      ),
    )
      .filter(
        (el) =>
          (el.textContent === name || el.title === name) &&
          el.getClientRects().length,
      )
      .map((el) => el.closest("[role=gridcell]"))
      .filter((el, i, list) => list.indexOf(el) === i);
  }
  close.onclick = done;
  timer = setTimeout(done, 120000);
  scrollCheck = setInterval(() => {
    if (location.pathname !== original) done();
  }, 700);
  window.addEventListener(
    "drop",
    (event) => {
      if (!event.isTrusted || location.pathname !== original) return;
      const files = event.dataTransfer?.files;
      if (!files?.length) return;
      if (files.length !== 1 || !/\.pdf$/i.test(files[0].name)) {
        done();
        return;
      }
      const name = files[0].name;
      if (matching(name).length) {
        status("A file with that name is already visible.");
        return;
      }
      label.textContent = "Waiting for the PDF to appear…";
      hint.textContent =
        "If it stays out of view, open it from Drive’s upload notification.";
      const seen = new Set(Array.from(document.querySelectorAll("[role=row]")));
      function check() {
        if (ctrl.signal.aborted || location.pathname !== original)
          return done();
        const hits = matching(name);
        if (hits.length > 1) return status("More than one match found.");
        const hit = hits[0];
        if (!hit || seen.has(hit.closest("[role=row]"))) return;
        if (hit.closest("[aria-busy=true],[aria-disabled=true]")) return;
        watch.disconnect();
        hit.dispatchEvent(
          new MouseEvent("dblclick", {
            bubbles: true,
            cancelable: true,
            view: window,
            detail: 2,
          }),
        );
        status("Your PDF is in Drive.");
        if (document.querySelector('iframe[src*="drive.google.com/viewer/"]'))
          done();
      }
      watch = new MutationObserver(() => {
        if (!probe)
          probe = setTimeout(() => {
            probe = null;
            check();
          }, 400);
      });
      watch.observe(document.body, { childList: true, subtree: true });
      clearTimeout(timer);
      timer = setTimeout(
        () => status("Drive may still be processing the file."),
        150000,
      );
    },
    { capture: true, once: true, signal: ctrl.signal },
  );
})();
