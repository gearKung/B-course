import "server-only";
import type { CommunityItem, CommunityTheme } from "@/lib/community";
import { CHRISTMAS_AREAS, getChristmasAreas, isChristmasSeason } from "@/lib/christmas";
import { getGlampingAreaCover, GLAMPING_AREAS } from "@/lib/glamping";
import { findRegion, getGuideSections, regionKeyword } from "@/lib/region-guide";
import { buildSampleCourse } from "@/lib/sample-course";
import type { SeasonArea } from "@/lib/season";
import { getYearEndAreas, isAfterChristmas, isYearEndSeason, YEAREND_AREAS } from "@/lib/yearend";

/**
 * 모두의 코스에 같이 올리는 B - Course 테마 코스:
 *   데이트(늘): 인기 동네의 반나절 코스 (지역 안내 페이지의 "코스 예시"와 같은 코스)
 *   글램핑(늘) · 크리스마스(11~12/25) · 연말·새해(12월~1/1)
 * 누르면 각 페이지로 가고, 조회수는 사람들이 올린 코스와 같은 순위로 센다 (id "pick-글램핑-가평").
 * 사진·코스는 각 페이지가 만들어 보관한 것을 같이 쓴다 (네이버 검색을 더 쓰지 않는다)
 */

const PICK = /^pick-(glamping|christmas|yearend|date)-([a-z0-9-]+)$/;

/** 데이트 테마 추천 코스를 보여 줄 동네 (데이트 검색이 많은 곳. 동네 페이지가 자주 열려 목록이 늘 보관돼 있다) */
const DATE_PICK_REGIONS: [string, string][] = [
  ["seoul", "seongsu"],
  ["seoul", "hongdae"],
  ["seoul", "jongno"],
  ["seoul", "jamsil"],
  ["seoul", "itaewon"],
  ["seoul", "yeouido"],
  ["seoul", "gangnam"],
  ["busan", "haeundae"],
];

/** 조회수를 올려도 되는 테마 코스 id인지 (아무 이름이나 순위에 끼워 넣지 못하게) */
export function isPickId(id: string) {
  const m = PICK.exec(id);
  if (!m) return false;
  const [, kind, areaId] = m;
  if (kind === "glamping") return GLAMPING_AREAS.some((a) => a.id === areaId);
  if (kind === "christmas") return CHRISTMAS_AREAS.some((a) => a.hotspotId === areaId);
  if (kind === "date") return DATE_PICK_REGIONS.some(([p, h]) => `${p}-${h}` === areaId);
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

/** 동네 페이지의 "반나절 데이트 코스 예시"를 데이트 테마 코스로 (목록이 없거나 못 만들면 그 동네는 뺀다) */
async function dateItems(): Promise<CommunityItem[]> {
  const items = await Promise.all(
    DATE_PICK_REGIONS.map(async ([provinceId, hotspotId]): Promise<CommunityItem | null> => {
      const region = findRegion(provinceId, hotspotId);
      if (!region?.hotspot) return null;
      const sections = await getGuideSections(region).catch(() => []);
      const name = regionKeyword(region);
      const sample = buildSampleCourse(name, Object.fromEntries(sections.map((s) => [s.category.id, s.places])));
      if (!sample) return null;
      const places = sample.schedule.items.map((it) => it.stop.place);
      const photoById = new Map(sections.flatMap((s) => s.places.map((p) => [p.id, p.photo] as const)));
      return {
        id: `pick-date-${provinceId}-${hotspotId}`,
        kind: "pick",
        title: `${region.hotspot.name} 반나절 데이트 코스`,
        nickname: null,
        theme: "date",
        area: region.hotspot.name,
        places: places.slice(0, 4).map((p) => p.name),
        placeCount: places.length,
        nights: 0,
        views: 0,
        createdAt: null,
        href: `/area/${provinceId}/${hotspotId}#sample-course`,
        cover: places.map((p) => photoById.get(p.id)).find(Boolean) ?? null,
      };
    }),
  );
  return items.filter((i): i is CommunityItem => i !== null);
}

export async function loadPicks(now = new Date()): Promise<CommunityItem[]> {
  const [dates, glamping, christmas, yearend] = await Promise.all([
    dateItems(),
    Promise.all(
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
    ),
    isChristmasSeason(now) && !isAfterChristmas(now)
      ? getChristmasAreas()
          .then((areas) => seasonItems(areas, "christmas", "christmas"))
          .catch(() => [])
      : Promise.resolve([]),
    isYearEndSeason(now)
      ? getYearEndAreas()
          .then((areas) => seasonItems(areas, "yearend", "yearend"))
          .catch(() => [])
      : Promise.resolve([]),
  ]);
  return [...christmas, ...yearend, ...dates, ...glamping];
}
