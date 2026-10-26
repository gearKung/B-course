import { PRESETS, instantiatePreset } from "@/lib/course/presets";
import { buildShareUrl } from "@/lib/course/share";
import { SITE_DESCRIPTION, SITE_TITLE, SITE_URL } from "@/lib/site";

function escapeXml(text: string) {
  return text.replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]!);
}

/** 연말 시즌 템플릿 코스를 RSS 항목으로 노출 (각 링크는 바로 열리는 공유 URL) */
export function GET() {
  const now = new Date().toUTCString();

  const items = PRESETS.map((preset) => {
    const link = buildShareUrl(SITE_URL, instantiatePreset(preset));
    const places = preset.stops.flatMap((s) => (s.place ? [s.place.name] : []));
    return `    <item>
      <title>${escapeXml(`${preset.emoji} ${preset.title}`)}</title>
      <link>${escapeXml(link)}</link>
      <guid isPermaLink="false">${SITE_URL}/#preset-${preset.id}</guid>
      <description>${escapeXml(`${preset.description} (${places.join(" → ")})`)}</description>
      <category>연말 코스</category>
    </item>`;
  }).join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(SITE_TITLE)}</title>
    <link>${SITE_URL}</link>
    <description>${escapeXml(SITE_DESCRIPTION)}</description>
    <language>ko</language>
    <lastBuildDate>${now}</lastBuildDate>
    <atom:link href="${SITE_URL}/rss.xml" rel="self" type="application/rss+xml" />
${items}
  </channel>
</rss>`;

  return new Response(xml, {
    headers: { "Content-Type": "application/rss+xml; charset=utf-8" },
  });
}
