import "server-only";
import type { CommunityItem, CommunityTheme } from "@/lib/community";
import { CHRISTMAS_AREAS, getChristmasAreas, isChristmasSeason } from "@/lib/christmas";
import { getGlampingAreaCover, GLAMPING_AREAS } from "@/lib/glamping";
import type { SeasonArea } from "@/lib/season";
import { getYearEndAreas, isAfterChristmas, isYearEndSeason, YEAREND_AREAS } from "@/lib/yearend";

/**
 * 모두의 코스에 같이 올리는 B - Course 테마 코스: 글램핑(늘) · 크리스마스(11~12/25) · 연말·새해(12월~1/1).
 * 누르면 각 테마 페이지로 가고, 조회수는 사람들이 올린 코스와 같은 순위로 센다 (id "pick-글램핑-가평").
 * 사진·코스는 테마 페이지가 하루 한 번 만들어 보관한 것을 같이 쓴다 (네이버 검색을 더 쓰지 않는다)
 */

const PICK = /^pick-(glamping|christmas|yearend)-([a-z0-9-]+)$/;

/** 조회수를 올려도 되는 테마 코스 id인지 (아무 이름이나 순위에 끼워 넣지 못하게) */
export function isPickId(id: string) {
  const m = PICK.exec(id);
  if (!m) return false;
  const [, kind, areaId] = m;
  if (kind === "glamping") return GLAMPING_AREAS.some((a) => a.id === areaId);
  if (kind === "christmas") return CHRISTMAS_AREAS.some((a) => a.hotspotId === areaId);
  return YEAREND_AREAS.some((a) => a.hotspotId === areaId);
}

function seasonItems(areas: SeasonArea[], kind: "christmas" | "yearend", theme: CommunityTheme): CommunityItem[] {
  return areas.flatMap((a) => {
    const course = a.courses[0];
    const names = course?.stops.flatMap((s) => (s.place ? [s.place.name] : [])) ?? [];
    if (names.length < 2) return [];
    const label = kind === "christmas" ? "크리스마스 데이트 코스" : "연말 데이트 코스";
    return [
      {
        id: `pick-${kind}-${a.hotspot.id}`,
        kind: "pick" as const,
        title: `${a.hotspot.name} ${label}`,
        nickname: null,
        theme,
        area: a.hotspot.name,
        places: names.slice(0, 4),
        placeCount: names.length,
        nights: 0,
        views: 0,
        createdAt: null,
        href: `/${kind}#${a.hotspot.id}`,
        cover: a.spots[0]?.photo ?? null,
      },
    ];
  });
}

export async function loadPicks(now = new Date()): Promise<CommunityItem[]> {
  const glamping = await Promise.all(
    GLAMPING_AREAS.map(
      async (area): Promise<CommunityItem> => ({
        id: `pick-glamping-${area.id}`,
        kind: "pick",
        title: `${area.name} 글램핑 1박 2일 코스`,
        nickname: null,
        theme: "glamping",
        area: area.name,
        places: area.sights.slice(0, 3),
        placeCount: 0,
        nights: 1,
        views: 0,
        createdAt: null,
        href: `/glamping/${area.id}`,
        cover: await getGlampingAreaCover(area).catch(() => null),
      }),
    ),
  );
  const christmas = isChristmasSeason(now) && !isAfterChristmas(now) ? seasonItems(await getChristmasAreas().catch(() => []), "christmas", "christmas") : [];
  const yearend = isYearEndSeason(now) ? seasonItems(await getYearEndAreas().catch(() => []), "yearend", "yearend") : [];
  return [...christmas, ...yearend, ...glamping];
}
