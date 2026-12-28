importScripts("routes.js");

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "view-link",
      title: "Open PDF link in Google Viewer",
      contexts: ["link"],
      targetUrlPatterns: ["https://*/*", "http://*/*", "file:///*"],
    });
    chrome.contextMenus.create({
      id: "home",
      title: "Vim PDF Reader · Files and settings",
      contexts: ["action"],
    });
  });
});

// Only an unguessable, temporary handle goes into browser history, never a local path.
async function home(tab, value = "", alert = "") {
  const active = PdfRoutes.inspect(tab?.url);
  const key = crypto.randomUUID();
  const site = active.kind === "web" ? active.pattern : "";
  await chrome.storage.session.set({
    [key]: { site, tab: tab?.id, value, alert, created: Date.now() },
  });
  await chrome.tabs.create({
    url: chrome.runtime.getURL("reader.html#" + key),
  });
  const all = await chrome.storage.session.get(null);
  const expired = Object.keys(all).filter(
    (k) => all[k]?.created < Date.now() - 300000,
  );
  if (expired.length) await chrome.storage.session.remove(expired);
}
async function open(tab, raw, link = false) {
  const r = PdfRoutes.inspect(raw);
  if (r.kind === "file") return home(tab, r.pdf ? r.url : "");
  if (["drive", "viewer"].includes(r.kind)) {
    if (link) return chrome.tabs.create({ url: r.url });
    return home(tab);
  }
  if (
    r.kind === "web" &&
    (link ||
      r.pdf ||
      /(?:\/pdf(?:\/|$)|[?&](?:format|type)=pdf(?:&|$))/i.test(r.url))
  ) {
    if (r.simple && r.pdf)
      return chrome.tabs.create({ url: PdfRoutes.viewer(r) });
    return home(
      tab,
      r.url,
      "Check the full address. Open only public files with Google.",
    );
  }
  if (link || (typeof raw === "string" && /\.pdf([?#]|$)/i.test(raw)))
    return home(
      tab,
      "",
      "For protected links, download the PDF and drop it here.",
    );
  return home(tab);
}
chrome.action.onClicked.addListener((tab) => open(tab, tab.url));
chrome.commands.onCommand.addListener((cmd, tab) => {
  if (cmd === "open-library") home(tab);
});
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "view-link") open(tab, info.linkUrl, true);
  if (info.menuItemId === "home") home(tab);
});

// Removing a site in Chrome's permissions UI must also disable any injected
// click handler in a tab that was already open.
chrome.permissions.onRemoved.addListener(async ({ origins }) => {
  if (!origins?.length) return;
  const { sites = [] } = await chrome.storage.local.get("sites");
  const removed = [];
  for (const site of sites) {
    const allowed = await chrome.permissions.contains({
      origins: [site.pattern],
    });
    if (!allowed) removed.push(site.id);
  }
  if (!removed.length) return;
  const current = await chrome.storage.local.get("sites");
  await chrome.storage.local.set({
    sites: (current.sites || []).filter((s) => !removed.includes(s.id)),
  });
  await Promise.all(
    removed.map((id) =>
      chrome.scripting.unregisterContentScripts({ ids: [id] }).catch(() => {}),
    ),
  );
});
