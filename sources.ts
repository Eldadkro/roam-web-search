import type { Result } from "./upstream.mjs";
export type Source = {
  url: string;
  title: string;
  preview: string;
  status: "snippet" | "page" | "failed";
  citation: string;
};
export function safeURL(value: string) {
  try {
    const u = new URL(value);
    if (
      ["https:", "http:"].includes(u.protocol) &&
      !u.username &&
      !u.password &&
      u.href.length <= 4096
    )
      return u;
  } catch {}
  return undefined;
}
const clean = (s: string, n: number) =>
  s.replace(/\s+/g, " ").trim().slice(0, n);
function target(url: string, status: Source["status"], preview: string) {
  const u = new URL(url);
  // Only page excerpts qualify for text fragments. Never turn a provider summary into a quotation.
  if (status === "page" && !u.hash && preview.length >= 25) {
    const plain = preview
      .replace(/\[([^\]]{1,180})\]\([^)]{1,700}\)/g, "$1")
      .replace(/^#{1,6}\s+/, "")
      .replace(/[`*]/g, "");
    const phrase =
      plain.match(/^.{20,145}?[.!?](?=\s|$)/u)?.[0] ??
      (plain.length <= 145
        ? plain
        : plain.slice(0, 145).replace(/\s+\S*$/, ""));
    if (phrase.length >= 20)
      u.hash =
        ":~:text=" +
        encodeURIComponent(phrase.toWellFormed()).replaceAll("-", "%2D");
  }
  return u.href.replaceAll("(", "%28").replaceAll(")", "%29");
}
export function evidence(r: Result, quote?: string) {
  const artifact = r.details.artifact;
  const data = r.structuredContent;
  const sources: Source[] = [];
  const seen = new Set<string>();
  const hits =
    artifact?.sources ??
    data?.urls ??
    data?.queries?.flatMap((q) => q.results) ??
    [];
  for (const hit of hits) {
    const u = safeURL(hit.url);
    if (!u) continue;
    // A search hit can supply a fragment of its own. Do not attribute it to the reader.
    if (u.hash.includes(":~:")) u.hash = u.hash.split(":~:")[0];
    if (seen.has(u.href)) continue;
    seen.add(u.href);
    const passage = hit.fetched
      ? artifact?.passages.find(
          (p) =>
            p.source_url === hit.url &&
            p.extraction_span &&
            p.origin !== "provider_summary",
        )
      : undefined;
    const full = hit.content || passage?.text;
    const content = quote && full?.includes(quote) ? quote : full;
    const status =
      hit.error || hit.fetch_error ? "failed" : content ? "page" : "snippet";
    const preview = clean(
      status === "failed"
        ? "Page could not be read."
        : content || hit.snippet || "",
      650,
    );
    sources.push({
      url: u.href,
      title: clean(hit.title || u.hostname, 180),
      status,
      preview,
      citation: `[${sources.length + 1}](${target(u.href, quote && content !== quote ? "snippet" : status, preview)})`,
    });
    if (sources.length >= 20) break;
  }
  return sources;
}
export function providerOf(r: Result) {
  return (
    r.details.artifact?.provider ||
    [
      ...new Set(
        r.structuredContent?.queries?.flatMap((q) =>
          q.providers?.length ? q.providers : q.provider ? [q.provider] : [],
        ),
      ),
    ].join(" + ")
  );
}
export type CardData = {
  route: string;
  count: number;
  ms: number;
  ok: boolean;
  rows: string[][];
  label: string;
};
// Nested calls retain only a 1024-character JSON subject. Prefer three links or one longer page excerpt.
export function compact(
  sources: Source[],
  route: string,
  ms: number,
  ok: boolean,
  label: string,
): CardData {
  const data: CardData = {
    route: clean(route, 65),
    count: sources.length,
    ms,
    ok,
    rows: [],
    label: clean(label, 95),
  };
  const fits = () => JSON.stringify(data).length <= 1024;
  for (const s of sources.slice(0, 6)) {
    data.rows.push([s.url, clean(s.title, 72), s.status, ""]);
    if (
      !fits() ||
      (JSON.stringify(data).length > 790 && data.rows.length > 1)
    ) {
      data.rows.pop();
      break;
    }
  }
  for (const [i, row] of data.rows.entries()) {
    row[3] = sources[i].preview.slice(
      0,
      Math.max(
        0,
        Math.floor(
          (1018 - JSON.stringify(data).length) / (data.rows.length - i),
        ),
      ),
    );
    while (!fits() && row[3]) row[3] = row[3].slice(0, -8);
  }
  return data;
}
export function citations(md: string) {
  const out: { number: string; url: string; passage: string }[] = [];
  for (const m of md
    .replace(/```[\s\S]*?```|`[^`\n]*`/g, "")
    .matchAll(/\[(\d{1,3})\]\((https?:\/\/[^\s()]+)\)/g)) {
    const u = safeURL(m[2]);
    if (!u || out.some((x) => x.url === u.href)) continue;
    let passage = "";
    if (u.hash.startsWith("#:~:text=")) {
      try {
        passage = decodeURIComponent(u.hash.slice(9)).slice(0, 350);
      } catch {}
    }
    out.push({ number: m[1], url: u.href, passage });
    if (out.length === 20) break;
  }
  return out;
}
