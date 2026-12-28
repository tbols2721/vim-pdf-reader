// No document contents, URLs or keyboard events leave this isolated world.
(() => {
  let surface,
    pages,
    dock,
    api,
    oldTrim = [],
    latest;
  function pageFragment() {
    const m = /^#page=([1-9]\d{0,5})$/.exec(location.hash);
    return m ? Number(m[1]) : 0;
  }
  let initialPage = pageFragment();
  function jumpToFragment() {
    if (!initialPage || !surface || pageElements().length < initialPage) return;
    nav.page(initialPage);
    initialPage = 0;
  }
  function pageElements() {
    return Array.from(pages?.children || []).filter(
      (el) => el.offsetHeight > 40,
    );
  }
  function topOf(el) {
    return (
      el.getBoundingClientRect().top -
      surface.getBoundingClientRect().top +
      surface.scrollTop
    );
  }
  function readPlace() {
    const list = pageElements();
    let lo = 0,
      hi = list.length - 1;
    const line = surface.scrollTop + Math.min(75, surface.clientHeight / 4);
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (topOf(list[mid]) <= line) lo = mid;
      else hi = mid - 1;
    }
    const el = list[lo];
    return {
      page: lo + 1,
      offset: el ? (surface.scrollTop - topOf(el)) / el.offsetHeight : 0,
      left: surface.scrollLeft,
    };
  }
  function seek(place) {
    const el = pageElements()[place.page - 1];
    surface.scrollLeft = place.left || 0;
    if (place.end) surface.scrollTop = surface.scrollHeight;
    else if (el)
      surface.scrollTop = Math.max(
        0,
        topOf(el) + el.offsetHeight * place.offset,
      );
    else surface.scrollTop = 0;
  }
  const nav = VimPDF.navigation({
    read: readPlace,
    seek,
    size: () => pageElements().length || 1,
    notice: (text) => dock?.say(text),
    changed: () => dock?.updateMarks(),
  });
  function locate() {
    // Both Docs Viewer and the Drive PDF iframe expose the same accessible document.
    const choices = document.querySelectorAll(
      "[role=main] [role=document],main [role=document]",
    );
    for (const doc of choices) {
      if (
        !doc.clientWidth ||
        !doc.querySelector("h2,[role=heading]") ||
        !doc.querySelector("img,canvas")
      )
        continue;
      if (
        !/\.pdf(?:\s|$)/i.test(document.title) &&
        !doc.querySelector("h2") &&
        !document.querySelector('input[aria-label*="Page" i]')
      )
        continue;
      for (
        let el = doc.parentElement;
        el && el !== document.body;
        el = el.parentElement
      ) {
        if (
          /auto|scroll/.test(getComputedStyle(el).overflowY) &&
          el.clientHeight > 40
        )
          return { doc, el };
      }
    }
  }
  function setTheme(s) {
    latest = s;
    if (!surface || !pages) return;
    const light = s.resolved === "light",
      electric = s.resolved === "electric",
      terminal = s.resolved === "terminal";
    const desk = light
      ? "#e5e8ed"
      : terminal || electric
        ? "#000000"
        : s.resolved === "night"
          ? "#090b0f"
          : "#1c2026";
    const bg = light ? "#ffffff" : electric || terminal ? "#000000" : "#14171d";
    const fg = light
      ? "#172331"
      : electric
        ? s.ink
        : terminal
          ? "#00ff00"
          : "#e8ebf2";
    const accent = electric
      ? "#00E5FF"
      : terminal
        ? fg
        : light
          ? "#006356"
          : "#76e6c3";
    surface.dataset.vprSurface = "";
    surface.style.setProperty("--vpr-desk", desk);
    pages.dataset.vprPages = "";
    pages.style.setProperty("--vpr-paper", s.filter);
    pages.style.setProperty(
      "--vpr-selection",
      electric ? "#202743b8" : "#467db299",
    );
    for (const el of oldTrim) el.removeAttribute("data-vpr-trim");
    const root =
      surface.closest("[role=main],main")?.parentElement?.parentElement;
    oldTrim = Array.from(
      root?.querySelectorAll("[role=toolbar],[role=menubar]") || [],
    ).filter(
      (el) =>
        el.offsetWidth > 200 &&
        el.offsetHeight < 110 &&
        el.getBoundingClientRect().top < 130 &&
        !pages.contains(el),
    );
    for (const el of oldTrim) {
      el.dataset.vprTrim = "";
      el.style.setProperty("--vpr-trim-bg", bg);
      el.style.setProperty("--vpr-trim-fg", fg);
    }
    dock.apply(s, bg, fg, accent);
  }
  function makeDock() {
    const host = document.createElement("div");
    host.id = "vim-pdf-reader-tools";
    const shadow = host.attachShadow({ mode: "closed" });
    function add(tag, parent, label) {
      const el = document.createElement(tag);
      parent.append(el);
      if (label) el.textContent = label;
      return el;
    }
    add(
      "style",
      shadow,
      `
      :host([hidden]){display:none!important}:host{all:initial;position:fixed;bottom:18px;right:18px;z-index:2147483646;color-scheme:dark;font:14px/1.5 system-ui,sans-serif;color:var(--fg);text-align:left}
      button,select,section{box-sizing:border-box;background:var(--bg);color:var(--fg);border:1px solid color-mix(in srgb,var(--fg) 28%,transparent);border-radius:10px;font:inherit}
      button{cursor:pointer;padding:6px 10px;font-weight:600}button:hover,button:focus-visible,select:focus-visible{outline:2px solid var(--hi)}
      #toggle{display:block;margin-left:auto;font:700 13px/1.5 monospace;box-shadow:0 2px 8px #0003;color:var(--hi);opacity:.75}
      #toggle:hover,#toggle:focus-visible{opacity:1}
      section{padding:16px;width:min(290px,88vw);max-height:70vh;overflow:auto;box-shadow:0 8px 32px #0004;margin-bottom:8px;border-radius:16px}
      strong{color:var(--hi);font-size:16px}select{width:100%;padding:8px;margin:9px 0 3px;background:var(--bg);color:var(--fg)}
      p{margin:10px 0;white-space:pre-line;font-size:13px} [hidden]{display:none!important} @media print{:host{display:none}}
    `,
    );
    const panel = add("section", shadow);
    panel.hidden = true;
    panel.setAttribute("aria-label", "PDF appearance and shortcuts");
    add("strong", panel, "Vim PDF Reader");
    const mode = add("select", panel),
      ink = add("select", panel);
    mode.setAttribute("aria-label", "Reading mode");
    ink.setAttribute("aria-label", "Electric ink");
    add(
      "p",
      panel,
      "j / k    Scroll down / up\nh / l    Scroll left / right\nd / u    Half a screen\ngg / G    Top / bottom\n42G    Go to page 42\n[ / ]    Previous / next page\nma    Mark this spot in the tab\n\'a    Go to mark a     \'\'    Jump back\nt    Next theme     p    Original colors\n?    Show or hide controls",
    );
    const marks = add("div", panel);
    marks.setAttribute("aria-label", "Marks in this tab");
    function updateMarks() {
      marks.replaceChildren();
      for (const [key, position] of nav.marks) {
        const go = add("button", marks, key + " · " + position.page);
        go.title = "Jump to mark " + key;
        go.onclick = () => {
          nav.recall(key);
          flip(false);
          go.blur();
        };
      }
    }
    const feedback = add("section", shadow);
    feedback.hidden = true;
    feedback.setAttribute("role", "status");
    let noticeTimer;
    function say(msg) {
      clearTimeout(noticeTimer);
      feedback.textContent = msg;
      feedback.hidden = false;
      noticeTimer = setTimeout(() => {
        feedback.hidden = true;
      }, 2000);
    }
    const reset = add("button", panel, "Original colors");
    const toggle = add("button", shadow, "Vim");
    toggle.id = "toggle";
    reset.style.marginTop = "10px";
    toggle.title = "Reading mode and Vim shortcuts (?)";
    toggle.setAttribute("aria-expanded", "false");
    function flip(show = panel.hidden) {
      panel.hidden = !show;
      toggle.setAttribute("aria-expanded", String(show));
    }
    toggle.onclick = () => {
      flip();
      toggle.blur();
    };
    reset.onclick = () => {
      api.original();
      reset.blur();
    };
    shadow.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        flip(false);
        toggle.focus();
        e.stopPropagation();
      }
    });
    document.body.append(host);
    return {
      host,
      say,
      updateMarks,
      flip,
      mode,
      ink,
      panel,
      apply(s, bg, fg, hi) {
        host.style.setProperty("--bg", bg);
        host.style.setProperty("--fg", fg);
        host.style.setProperty("--hi", hi);
        host.style.colorScheme = s.resolved === "light" ? "light" : "dark";
        mode.value = s.mode;
        ink.value = s.ink;
        ink.hidden = s.mode !== "electric";
        reset.textContent = s.peek ? "Restore theme" : "Original colors";
        toggle.textContent = s.peek
          ? "Original"
          : "Vim · " +
            VimPDF.modes[s.mode]
              .replace("Pro Hacker ", "")
              .replace(" Reader", "");
      },
    };
  }
  function sync() {
    if (pages?.isConnected && surface?.isConnected && pages.clientWidth)
      return jumpToFragment();
    const pair = locate();
    if (!pair) {
      if (dock) dock.host.hidden = true;
      pages = surface = null;
      return;
    }
    if (pages !== pair.doc) {
      nav.reset();
      dock?.updateMarks();
      handle.reset();
    }
    pages = pair.doc;
    surface = pair.el;
    if (!dock) {
      dock = makeDock();
      api = VimPDF.appearance(setTheme);
      VimPDF.controls(dock.mode, dock.ink, api);
    } else {
      dock.host.hidden = false;
      setTheme(latest);
    }
    jumpToFragment();
  }
  const handle = VimPDF.keyboard(
    () => surface,
    {
      t: () => api.cycle(),
      p: () => api.original(),
      "?": () => dock.flip(),
    },
    nav,
  );
  window.addEventListener(
    "keydown",
    (event) => {
      if (VimPDF.typing(event)) return handle.reset();
      if (
        !surface?.isConnected ||
        !surface.clientHeight ||
        event.composedPath().includes(dock.host)
      )
        return;
      if (event.key === "Escape" && !dock.panel.hidden) {
        dock.flip(false);
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (
        document
          .querySelector(
            "[role=dialog][aria-modal=true]:not([aria-hidden=true])",
          )
          ?.contains(surface) === false
      )
        return;
      handle(event);
    },
    true,
  );
  let queued = false,
    frame = 0;
  function schedule() {
    if (queued || !document?.documentElement || !chrome.runtime?.id) return;
    queued = true;
    frame = requestAnimationFrame(() => {
      queued = false;
      if (document?.body) sync();
    });
  }
  const observer = new MutationObserver(schedule);
  const resume = () => {
    observer.observe(document, { subtree: true, childList: true });
    schedule();
  };
  window.addEventListener("pagehide", () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    queued = false;
  });
  window.addEventListener("pageshow", resume);
  resume();
  window.addEventListener("resize", schedule);
  window.addEventListener("hashchange", () => {
    initialPage = pageFragment();
    schedule();
  });
  document.addEventListener("load", schedule, true);
  schedule();
})();
