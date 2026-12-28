/* Shared by the service worker, file picker, and opt-in link handler. */
var PdfRoutes = (() => {
  function inspect(raw) {
    let u;
    try {
      u = new URL(raw);
    } catch {
      return { kind: "invalid" };
    }
    if (u.protocol === "file:")
      return { kind: "file", url: u.href, pdf: /\.pdf$/i.test(u.pathname) };
    if (!["http:", "https:"].includes(u.protocol) || u.username || u.password)
      return { kind: "invalid" };
    const host = u.hostname.toLowerCase().replace(/\.$/, "");
    if (
      u.origin === "https://drive.google.com" &&
      /^\/file\/(?:u\/\d+\/)?d\/[a-zA-Z0-9_-]+(?:\/|$)/.test(u.pathname)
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
    u.hash = "";
    return {
      kind: "web",
      url: u.href,
      pdf: /\.pdf$/i.test(u.pathname),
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
    return (
      "https://docs.google.com/gview?url=" + encodeURIComponent(result.url)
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
      !link.includes("#")
      ? viewer(to)
      : null;
  }
  return { inspect, viewer, autoTarget };
})();
