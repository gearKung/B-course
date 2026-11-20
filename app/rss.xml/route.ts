import { PROVINCES } from "@/lib/course/regions";
import { DATE_TYPES } from "@/lib/date-test";
import { GLAMPING_AREAS } from "@/lib/glamping";
import { SITE_DESCRIPTION, SITE_TITLE, SITE_URL } from "@/lib/site";

function escapeXml(text: string) {
  return text.replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]!);
}

type Item = { title: string; path: string; description: string; category: string };

/**
 * RSS: 네이버 서치어드바이저가 새 페이지를 빨리 찾도록 검색에 올릴 페이지(글램핑·지역 가이드)를 담는다.
 * 공유 코스 링크(?c=)는 검색에서 빼는 페이지라 넣지 않는다.
 */
function items(): Item[] {
  const glamping: Item[] = [
    {
      title: "경기도·강원도·충청도 글램핑 추천 · 서울 근교 글램핑 · 1박 2일 코스",
      path: "/glamping",
      description: `${GLAMPING_AREAS.map((a) => a.name).join("·")} 글램핑장과 근처 마트·카페·맛집을 1박 2일 코스로 묶었어요.`,
      category: "글램핑",
    },
    ...GLAMPING_AREAS.map((a) => ({
      title: `${a.name} 글램핑 추천 · 애견동반·수영장 글램핑장 · 1박 2일 코스`,
      path: `/glamping/${a.id}`,
      description: `${a.name} 글램핑장 인기 순위와 애견동반·수영장 글램핑, 1박 2일 코스. ${a.intro}`,
      category: "글램핑",
    })),
  ];
  const areas: Item[] = PROVINCES.flatMap((p) => [
    {
      title: `${p.name} 데이트 코스 추천 · 가볼만한곳 · 맛집 · 카페`,
      path: `/area/${p.id}`,
      description: `${p.name} 데이트 코스 짜기: 리뷰 많은 ${p.name} 맛집·카페·가볼만한곳과 실내 데이트 장소를 모았어요.`,
      category: "데이트 코스",
    },
    ...p.hotspots.map((h) => {
      const kw = h.name.replace(/·/g, " ");
      return {
        title: `${kw} 데이트 코스 추천 · 가볼만한곳 · 맛집 · 카페`,
        path: `/area/${p.id}/${h.id}`,
        description: `${kw} 데이트 코스 짜기: 리뷰 많은 ${kw} 맛집·카페·가볼만한곳과 실내 데이트 장소를 모았어요.`,
        category: "데이트 코스",
      };
    }),
  ]);
  const tools: Item[] = [
    {
      title: "데이트 유형 테스트 · 나에게 맞는 데이트 코스 추천",
      path: "/test",
      description: "질문 8개로 알아보는 나의 데이트 유형. 결과에 맞는 실제 데이트 코스를 동네별로 바로 짜 드려요.",
      category: "데이트 유형 테스트",
    },
    ...DATE_TYPES.map((t) => ({
      title: `${t.emoji} ${t.name} · 데이트 유형 테스트 결과`,
      path: `/test/${t.id}`,
      description: `${t.tagline}. ${t.description}`,
      category: "데이트 유형 테스트",
    })),
    {
      title: "약속 장소 중간 지점 찾기 · 친구와 만나기 좋은 곳 추천",
      path: "/midpoint",
      description: "각자 출발지를 넣으면 가장 멀리서 오는 사람도 덜 걸리는 공평한 약속 장소를 찾아 드려요.",
      category: "약속 장소",
    },
    {
      title: "크리스마스 데이트 코스 추천 · 서울 트리·일루미네이션 명소 · 연말 데이트",
      path: "/christmas",
      description: "명동·종로·잠실·여의도·성수·강남·해운대·서면의 크리스마스 트리, 일루미네이션, 크리스마스 마켓과 근처 기념일 레스토랑을 모았어요.",
      category: "크리스마스 데이트",
    },
    {
      title: "연말 데이트 코스 추천 · 해넘이·카운트다운·새해 해돋이 명소",
      path: "/yearend",
      description: "보신각 제야의 종, 롯데월드타워 카운트다운, 한강 해넘이, 남산·해운대·정동진 해돋이 명소와 근처 연말 디너 레스토랑을 모았어요.",
      category: "연말 데이트",
    },
  ];
  return [...tools, ...glamping, ...areas];
}

export function GET() {
  const now = new Date().toUTCString();
  const body = items()
    .map(
      (it) => `    <item>
      <title>${escapeXml(it.title)}</title>
      <link>${SITE_URL}${it.path}</link>
      <guid isPermaLink="true">${SITE_URL}${it.path}</guid>
      <description>${escapeXml(it.description)}</description>
      <category>${escapeXml(it.category)}</category>
      <pubDate>${now}</pubDate>
    </item>`,
    )
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(SITE_TITLE)}</title>
    <link>${SITE_URL}</link>
    <description>${escapeXml(SITE_DESCRIPTION)}</description>
    <language>ko</language>
    <lastBuildDate>${now}</lastBuildDate>
    <atom:link href="${SITE_URL}/rss.xml" rel="self" type="application/rss+xml" />
${body}
  </channel>
</rss>`;

  return new Response(xml, {
    headers: { "Content-Type": "application/rss+xml; charset=utf-8", "Cache-Control": "public, s-maxage=86400" },
  });
}
