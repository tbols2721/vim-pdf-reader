// PDF coordinates and reading preferences for the offline reader.
export function documentKey(file, size) {
  const id = file.fingerprints?.filter(Boolean).join("-");
  return id && /^[\da-f-]{8,160}$/i.test(id)
    ? "place:" + id + ":" + size
    : null;
}

export function parsePlace(saved, pages) {
  if (
    !saved ||
    !Number.isInteger(saved.page) ||
    saved.page < 1 ||
    saved.page > pages
  )
    return null;
  const bounded = (n, min, max, backup) =>
    Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : backup;
  return {
    page: saved.page,
    offset: bounded(saved.offset, -1, 1, 0),
    left: bounded(saved.left, 0, 120000, 0),
    rotation: [0, 90, 180, 270].includes(saved.rotation) ? saved.rotation : 0,
    zoom: bounded(saved.zoom, 0.4, 4, 1),
    fitPage: saved.fitPage === true,
    marks: saved.marks && typeof saved.marks === "object" ? saved.marks : {},
  };
}

// A PDF destination can be a name, a page reference, or a zero-based page index.
export async function destination(file, dest, rotation) {
  const parts =
    typeof dest === "string" ? await file.getDestination(dest) : dest;
  if (!Array.isArray(parts) || parts[0] == null) return null;
  const at =
    typeof parts[0] === "number" ? parts[0] : await file.getPageIndex(parts[0]);
  if (!Number.isInteger(at) || at < 0 || at >= file.numPages) return null;
  const result = { page: at + 1, offset: 0, left: 0 };
  const mode = parts[1]?.name;
  const y =
    mode === "XYZ"
      ? parts[3]
      : ["FitH", "FitBH"].includes(mode)
        ? parts[2]
        : null;
  if (Number.isFinite(y)) {
    const page = await file.getPage(at + 1);
    const view = page.getViewport({
      scale: 1,
      rotation: (page.rotate + rotation) % 360,
    });
    const [, top] = view.convertToViewportPoint(
      Number.isFinite(parts[2]) && mode === "XYZ" ? parts[2] : 0,
      y,
    );
    result.offset = Math.min(0.99, Math.max(0, top / view.height - 0.018));
  }
  return result;
}
export function webLink(raw) {
  try {
    const u = new URL(raw);
    return ["https:", "http:"].includes(u.protocol) &&
      !u.username &&
      !u.password
      ? u.href
      : null;
  } catch {
    return null;
  }
}
function linkNode(item, follow, label) {
  const url = webLink(item.url);
  if (!url && item.dest == null) return null;
  const button = document.createElement(url ? "a" : "button");
  if (url) {
    button.href = url;
    button.target = "_blank";
    button.rel = "noopener noreferrer";
    button.title = url;
  } else {
    button.type = "button";
    button.title = label;
    button.onclick = () => follow(item.dest);
  }
  button.setAttribute(
    "aria-label",
    url ? label + " · " + new URL(url).host : label,
  );
  return button;
}
export function pageLinks(items, viewport, follow) {
  const group = document.createElement("div");
  group.className = "pageLinks";
  for (const item of items) {
    if (
      item.subtype !== "Link" ||
      !Array.isArray(item.rect) ||
      item.rect.length !== 4
    )
      continue;
    const node = linkNode(item, follow, "Follow PDF link");
    if (!node) continue;
    const [x1, y1, x2, y2] = item.rect;
    if (!item.rect.every(Number.isFinite)) continue;
    const [a, b] = viewport.convertToViewportPoint(x1, y1);
    const [c, d] = viewport.convertToViewportPoint(x2, y2);
    if (![a, b, c, d].every(Number.isFinite)) continue;
    Object.assign(node.style, {
      left: (100 * Math.min(a, c)) / viewport.width + "%",
      top: (100 * Math.min(b, d)) / viewport.height + "%",
      width: (100 * Math.abs(c - a)) / viewport.width + "%",
      height: (100 * Math.abs(d - b)) / viewport.height + "%",
    });
    group.append(node);
  }
  return group;
}
export function outlineList(items, follow) {
  const list = document.createElement("div");
  list.className = "outlineList";
  // Iterate in document order, keeping deeply nested PDF entries readable.
  const pending = [...items].reverse().map((item) => ({ item, level: 0 }));
  while (pending.length) {
    const { item, level } = pending.pop();
    const label = item.title || "Untitled section";
    const row =
      linkNode(item, follow, label) || document.createElement("strong");
    row.textContent = label + (row.tagName === "A" ? " ↗" : "");
    row.style.paddingInlineStart = 10 + Math.min(level, 7) * 14 + "px";
    list.append(row);
    for (let i = (item.items?.length || 0) - 1; i >= 0; i--)
      pending.push({ item: item.items[i], level: level + 1 });
  }
  return list;
}
