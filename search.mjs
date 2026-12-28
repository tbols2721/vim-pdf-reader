// Match across PDF text fragments. Preserve source offsets for highlighting.
export function normalize(text) {
  return text
    .normalize("NFKC")
    .replace(/\u00ad/g, "")
    .toLowerCase()
    .replace(/ς/g, "σ")
    .replace(/\s+/gu, " ");
}
const rawText = (runs) =>
  runs.map((r) => r.str + (r.hasEOL ? "\n" : "")).join("");
function* occurrences(body, term) {
  if (!term) return;
  for (
    let i = body.indexOf(term);
    i !== -1;
    i = body.indexOf(term, i + term.length)
  )
    yield i;
}
export function countMatches(runs, term) {
  let hits = 0;
  for (const _ of occurrences(normalize(rawText(runs)), term)) hits++;
  return hits;
}

let segmenter;
function* clusters(raw) {
  // Group combining marks and Hangul jamo, even across a span boundary.
  if (/[\p{M}\u1100-\u11ff]/u.test(raw)) {
    segmenter ??= new Intl.Segmenter("und", { granularity: "grapheme" });
    for (const { segment } of segmenter.segment(raw)) yield segment;
  } else yield* raw;
}
export function matchLocations(runs, term) {
  if (!term) return [];
  const raw = rawText(runs),
    body = normalize(raw);
  if (!body.includes(term)) return [];
  // Most pages need no offset map. For ligatures or repeated whitespace, map
  // each normalized UTF-16 code unit to the source grapheme that produced it.
  let starts, ends;
  if (body.length !== raw.length || /[^\x00-\x7f]/.test(raw)) {
    starts = [];
    ends = [];
    let i = 0,
      space = false;
    for (const cluster of clusters(raw)) {
      for (const unit of normalize(cluster).split("")) {
        if (space && unit === " ") continue;
        space = unit === " ";
        starts.push(i);
        ends.push(i + cluster.length);
      }
      i += cluster.length;
    }
  }
  // Hits are visited in order. Resolve only the endpoints to PDF.js text nodes.
  let run = 0,
    base = 0;
  function point(index, after) {
    while (run < runs.length - 1 && index >= base + runs[run].str.length) {
      base += runs[run].str.length + (runs[run].hasEOL ? 1 : 0);
      run++;
    }
    return [run, index - base + after];
  }
  const matches = [];
  for (const pos of occurrences(body, term)) {
    const last = pos + term.length - 1;
    const firstOffset = starts ? starts[pos] : pos,
      lastOffset = ends ? ends[last] - 1 : last;
    matches.push([point(firstOffset, 0), point(lastOffset, 1)]);
  }
  return matches;
}
export function textRanges(runs, nodes, term) {
  return matchLocations(runs, term).map(([[a, b], [c, d]]) => {
    const from = nodes[a]?.firstChild,
      to = nodes[c]?.firstChild;
    if (!from || !to || b < 0 || d < 0 || from.length < b || to.length < d)
      return null;
    const range = from.ownerDocument.createRange();
    range.setStart(from, b);
    range.setEnd(to, d);
    return range;
  });
}
