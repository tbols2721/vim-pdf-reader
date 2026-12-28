// This file is only registered when the user turns on a specific site's shortcut.
(() => {
  if (globalThis.vimPdfLinksInstalled) return;
  globalThis.vimPdfLinksInstalled = true;
  let enabled = false;
  const pattern = location.protocol + "//" + location.hostname + "/*";
  function sync(sites) {
    enabled = Array.isArray(sites) && sites.some((s) => s.pattern === pattern);
  }
  chrome.storage.local.get("sites").then(({ sites }) => sync(sites));
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.sites) sync(changes.sites.newValue);
  });
  addEventListener(
    "click",
    (event) => {
      if (
        !enabled ||
        !chrome.runtime?.id ||
        !event.isTrusted ||
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey ||
        event.button !== 0
      )
        return;
      const a = event
        .composedPath()
        .find((el) => el instanceof HTMLAnchorElement);
      if (
        !a ||
        !a.href ||
        a.hasAttribute("download") ||
        (a.target && !["_self", "_blank"].includes(a.target))
      )
        return;
      const target = PdfRoutes.autoTarget(location.href, a.href);
      if (!target) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (a.target === "_blank")
        window.open(target, "_blank", "noopener,noreferrer");
      else location.assign(target);
    },
    true,
  );
})();
