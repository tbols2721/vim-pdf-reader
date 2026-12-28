/* The same keyboard and appearance code runs in the built-in and Google readers. */
var VimPDF = (() => {
  const modes = {
    device: "Device",
    light: "Light",
    dark: "Dark",
    night: "Night",
    terminal: "Terminal Reader",
    electric: "Pro Hacker Electric",
  };
  // Pro Hacker Theme Electric 0.2.0, tbols2721/hacker-theme-vscode/src/theme.mjs
  const inks = {
    "Hacker green": "#11C700",
    "Neon green": "#39FF14",
    "Electric cyan": "#00E5FF",
    "Electric blue": "#50ABFF",
    "Sky blue": "#72D2FF",
    Turquoise: "#00FFB3",
    Mint: "#86FFAD",
    "Acid lime": "#E0FF24",
    Violet: "#C182FF",
    Magenta: "#FF2BEB",
    Coral: "#FF726D",
    Orange: "#FF983D",
    Sage: "#81A58B",
    Gray: "#AAAAAA",
    White: "#FFFFFF",
  };
  function paperMatrix(hex, electric) {
    // Map white paper to black and black print to the selected ink color.
    // In Electric, tint colored graphics along the red and blue axes.
    const rows = hex
      .slice(1)
      .match(/../g)
      .map((pair, i) => {
        const n = parseInt(pair, 16) / 255;
        const bias = electric
          ? [
              [0.92, -0.92, 0],
              [-0.6, 0.1, 0.5],
              [0.65, -1.65, 1],
            ][i]
          : [0, 0, 0];
        return [
          ...[0.2126, 0.7152, 0.0722].map((v, c) => bias[c] - n * v),
          0,
          n,
        ];
      });
    return [...rows.flat(), 0, 0, 0, 1, 0]
      .map((v) => Number(v.toFixed(7)))
      .join(" ");
  }
  function filterNode() {
    const create = (tag) =>
      document.createElementNS("http://www.w3.org/2000/svg", tag);
    const svg = create("svg"),
      defs = create("defs"),
      filter = create("filter"),
      matrix = create("feColorMatrix");
    svg.setAttribute("width", "0");
    svg.setAttribute("height", "0");
    svg.setAttribute("aria-hidden", "true");
    svg.style.position = "absolute";
    svg.style.pointerEvents = "none";
    filter.id = "vpr-paper-ink";
    filter.setAttribute("color-interpolation-filters", "sRGB");
    filter.setAttribute("x", "0%");
    filter.setAttribute("y", "0%");
    filter.setAttribute("width", "100%");
    filter.setAttribute("height", "100%");
    matrix.setAttribute("type", "matrix");
    filter.append(matrix);
    defs.append(filter);
    svg.append(defs);
    document.body.append(svg);
    return matrix;
  }
  function appearance(callback) {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const matrix = filterNode();
    let state = { mode: "device", ink: inks["Hacker green"] },
      peek = false,
      changed = false;
    function apply() {
      const resolved =
        state.mode === "device"
          ? media.matches
            ? "dark"
            : "light"
          : state.mode;
      const paper = peek ? "dark" : resolved;
      const isElectric = paper === "electric";
      const ink = isElectric ? state.ink : "#00FF00";
      matrix.setAttribute("values", paperMatrix(ink, isElectric));
      const filter =
        paper === "night"
          ? "invert(1) hue-rotate(180deg) brightness(.87)"
          : ["electric", "terminal"].includes(paper)
            ? "url(#vpr-paper-ink)"
            : "none";
      callback({ ...state, resolved, filter, peek });
    }
    function read(saved) {
      if (!saved) return;
      if (Object.hasOwn(modes, saved.mode)) state.mode = saved.mode;
      if (Object.values(inks).includes(saved.ink)) state.ink = saved.ink;
    }
    function set(mode, ink = state.ink) {
      changed = true;
      read({ mode, ink });
      peek = false;
      apply();
      chrome.storage.local.set({ appearance: state }).catch(() => {});
    }
    function cycle() {
      const options = Object.keys(modes);
      set(options[(options.indexOf(state.mode) + 1) % options.length]);
    }
    function original() {
      peek = !peek;
      apply();
    }
    media.addEventListener("change", apply);
    apply();
    chrome.storage.local.get("appearance").then((r) => {
      if (!changed) {
        read(r.appearance);
        apply();
      }
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.appearance) {
        read(changes.appearance.newValue);
        peek = false;
        apply();
      }
    });
    return { set, cycle, original, current: () => ({ ...state, peek }) };
  }
  function controls(modeSelect, inkSelect, api) {
    for (const [v, n] of Object.entries(modes))
      modeSelect.add(new Option(n, v));
    for (const [n, v] of Object.entries(inks)) inkSelect.add(new Option(n, v));
    modeSelect.onchange = () => {
      api.set(modeSelect.value);
      modeSelect.blur();
    };
    inkSelect.onchange = () => {
      api.set("electric", inkSelect.value);
      inkSelect.blur();
    };
    const current = api.current();
    modeSelect.value = current.mode;
    inkSelect.value = current.ink;
    inkSelect.hidden = current.mode !== "electric";
  }
  function typing(e) {
    return (
      e.isComposing ||
      e.altKey ||
      e.metaKey ||
      e.ctrlKey ||
      e.defaultPrevented ||
      e
        .composedPath()
        .some(
          (t) =>
            t?.isContentEditable ||
            t?.matches?.(
              "input,textarea,select,[role=textbox],[role=combobox],[role=searchbox],[role=spinbutton],[role=slider],[role=menuitem],[contenteditable]:not([contenteditable=false])",
            ),
        )
    );
  }
  // Both viewers store positions relative to a page so marks survive a resize.
  function navigation({
    read,
    seek,
    size,
    changed = () => {},
    notice = () => {},
  }) {
    const marks = new Map();
    let previous = null;
    function jump(target) {
      const total = size();
      if (!total || !Number.isFinite(target?.page)) return;
      previous = read();
      seek({
        ...target,
        page: Math.min(total, Math.max(1, Math.round(target.page))),
      });
    }
    const page = (number) => jump({ page: number, offset: 0, left: 0 });
    function mark(letter) {
      if (!size() || !/^[a-z]$/.test(letter)) return;
      const at = read();
      marks.set(letter, at);
      changed();
      notice("Mark " + letter + " · page " + at.page);
    }
    function recall(letter) {
      const target = letter === "'" ? previous : marks.get(letter);
      if (target) jump(target);
      else
        notice(
          letter === "'" ? "No previous jump" : "Mark " + letter + " is empty",
        );
    }
    function reset(saved = {}) {
      marks.clear();
      previous = null;
      for (const [name, pt] of Object.entries(saved)) {
        if (
          /^[a-z]$/.test(name) &&
          Number.isInteger(pt?.page) &&
          pt.page > 0 &&
          pt.page <= size() &&
          Number.isFinite(pt.offset) &&
          Number.isFinite(pt.left)
        )
          marks.set(name, pt);
      }
    }
    function remove(letter) {
      marks.delete(letter);
      changed();
    }
    return {
      marks,
      mark,
      recall,
      jump,
      page,
      reset,
      remove,
      move: (amount) => page(read().page + amount),
      edge: (end) => jump({ page: end ? size() : 1, end, offset: 0, left: 0 }),
    };
  }
  function keyboard(getBox, extras = {}, nav = null) {
    let prefix = "",
      count = "",
      stamp = 0;
    function clear() {
      prefix = count = "";
    }
    function handle(e) {
      if (typing(e)) return clear();
      const box = getBox();
      if (!box || box.clientHeight < 1) return clear();
      const k = e.key;
      if (
        k === " " &&
        e
          .composedPath()
          .some((t) => t?.matches?.("button,[role=button],a[href]"))
      )
        return clear();
      if (Date.now() - stamp > 1800) clear();
      const consume = () => {
        e.preventDefault();
        e.stopImmediatePropagation();
      };
      // Pressing Shift to type an uppercase command must preserve the count.
      if (k === "Shift") return;
      if (prefix === "m" || prefix === "'") {
        const mode = prefix;
        clear();
        if (/^[a-z]$/.test(k) || (mode === "'" && k === "'")) {
          consume();
          if (mode === "m") nav.mark(k);
          else nav.recall(k);
          return;
        }
        if (k === "Escape") {
          consume();
          return;
        }
      }
      if (nav && !prefix && (/^[1-9]$/.test(k) || (k === "0" && count))) {
        if (count.length < 6) count += k;
        stamp = Date.now();
        consume();
        return;
      }
      if (nav && (k === "m" || k === "'")) {
        prefix = k;
        count = "";
        stamp = Date.now();
        consume();
        return;
      }
      if (k === "g" && prefix !== "g") {
        prefix = "g";
        stamp = Date.now();
        consume();
        return;
      }
      const n = Number(count) || 1;
      const hasCount = !!count,
        wasPending = !!(count || prefix);
      clear();
      const unit = 60,
        half = Math.round(box.clientHeight / 2),
        page = Math.max(1, box.clientHeight - 40);
      const dy = {
        j: unit,
        k: -unit,
        d: half,
        u: -half,
        " ": e.shiftKey ? -page : page,
      };
      if (k === "g" || k === "G") {
        if (nav) {
          if (hasCount) nav.page(n);
          else nav.edge(k === "G");
        } else box.scrollTop = k === "G" ? box.scrollHeight : 0;
      } else if (nav && (k === "[" || k === "]")) nav.move(k === "]" ? n : -n);
      else if (Object.hasOwn(dy, k)) box.scrollTop += dy[k] * n;
      else if (k === "h" || k === "l")
        box.scrollLeft += (k === "h" ? -unit : unit) * n;
      else if (k === "Escape" && wasPending) {
        consume();
        return;
      } else if (Object.hasOwn(extras, k)) {
        if (!e.repeat) extras[k]();
      } else return;
      consume();
    }
    handle.reset = clear;
    return handle;
  }
  return {
    modes,
    inks,
    keyboard,
    typing,
    appearance,
    controls,
    paperMatrix,
    navigation,
  };
})();
