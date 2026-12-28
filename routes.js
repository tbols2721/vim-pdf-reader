/* Shared by the service worker, file picker, and opt-in link handler. */
var PdfRoutes = (() => {
  // Keep only the PDF page number. Never include a fragment in Google's fetch URL.
  function pageNumber(url) {
    const value = new URLSearchParams(url.hash.slice(1)).get("page");
    return /^[1-9]\d{0,5}$/.test(value) ? Number(value) : 0;
  }
  function inspect(raw) {
    let u;
    try {
      u = new URL(raw);
    } catch {
      return { kind: "invalid" };
    }
    if (u.protocol === "file:")
      return {
        kind: "file",
        url: u.href,
        page: pageNumber(u),
        pdf: /\.pdf$/i.test(u.pathname),
      };
    if (!["http:", "https:"].includes(u.protocol) || u.username || u.password)
      return { kind: "invalid" };
    const host = u.hostname.toLowerCase().replace(/\.$/, "");
    if (
      u.origin === "https://drive.google.com" &&
      (/^\/file\/(?:u\/\d+\/)?d\/[a-zA-Z0-9_-]+(?:\/|$)/.test(u.pathname) ||
        (u.pathname === "/open" &&
          /^[a-zA-Z0-9_-]+$/.test(u.searchParams.get("id") || "")))
    )
      return { kind: "drive", url: u.href };
    if (
      u.origin === "https://docs.google.com" &&
      /^\/(gview|viewer)\/?$/.test(u.pathname)
    )
      return { kind: "viewer", url: u.href };
    if (["drive.google.com", "docs.google.com"].includes(host))
      return { kind: "google" };
    // Reject LANs, bare local names and IP literals. Only public links belong in gview.
    if (
      !host.includes(".") ||
      host.includes(":") ||
      /^\d+(\.\d+){3}$/.test(host) ||
      /\.(?:local|localdomain|localhost|internal|home|lan|corp|intranet|test|invalid|onion|arpa)$/.test(
        host,
      )
    )
      return { kind: "private" };
    if (
      [...u.searchParams.keys()].some((k) =>
        /(token|secret|auth|credential|ticket|password|signature|session|^sig$|^key$|^code$|^x-amz-|^x-goog-)/i.test(
          k,
        ),
      )
    )
      return { kind: "private" };
    // arXiv also publishes PDFs without a filename extension.
    const paper =
      ["arxiv.org", "www.arxiv.org", "export.arxiv.org"].includes(host) &&
      /^\/pdf\/(?:\d{4}\.\d{4,5}|[a-z-]+(?:\.[a-z-]+)?\/\d{7})(?:v\d+)?$/i.test(
        u.pathname,
      );
    const page = pageNumber(u);
    u.hash = page ? "page=" + page : "";
    return {
      kind: "web",
      url: u.href,
      pdf: paper || /\.pdf$/i.test(u.pathname),
      origin: u.origin,
      pattern: u.protocol + "//" + u.hostname + "/*",
      simple:
        !u.search &&
        !u.port &&
        !u.pathname.includes(";") &&
        !/%3[fF]/.test(u.pathname),
    };
  }
  function viewer(result) {
    if (result.kind === "viewer" || result.kind === "drive") return result.url;
    if (result.kind !== "web")
      throw Error(
        "Use a public HTTP or HTTPS address, or open the downloaded file.",
      );
    const url = new URL(result.url);
    const page = pageNumber(url);
    url.hash = "";
    return (
      "https://docs.google.com/gview?url=" +
      encodeURIComponent(url.href) +
      (page ? "#page=" + page : "")
    );
  }
  function autoTarget(page, link) {
    const from = inspect(page),
      to = inspect(link);
    return from.kind === "web" &&
      to.kind === "web" &&
      from.origin === to.origin &&
      to.simple &&
      to.pdf &&
      (!link.includes("#") ||
        /^#page=[1-9]\d{0,5}$/.test(link.slice(link.indexOf("#"))))
      ? viewer(to)
      : null;
  }
  return { inspect, viewer, autoTarget };
})();
