import "server-only";
import { PROVINCES, type Hotspot, type Province } from "@/lib/course/regions";
import type { Trend } from "@/lib/course/trends";
import type { Place } from "@/lib/course/types";
import { isNaverSearchEnabled, searchPopular, searchSeasonalSpots } from "@/lib/naver-local";
import { getCategory } from "@/lib/course/categories";

/**
 * /christmas — 크리스마스·연말 데이트 코스.
 * 11월 중순부터 "크리스마스 데이트 코스", "연말 데이트" 검색이 크게 늘어 미리 수집되도록 페이지를 둔다.
 * 동네마다 크리스마스·빛축제·크리스마스 마켓·백화점·크리스마스 카페로 찾은 곳 중 블로그에 "크리스마스"와 함께 나온 곳만 싣고,
 * 근처 분위기 좋은 저녁 맛집을 함께 보여준다. 하루 한 번 갱신.
 */

export const CHRISTMAS_REVALIDATE = 86400;

/** 크리스마스에 사람들이 많이 찾는 동네 (지역 페이지 핫스팟 id) */
const AREAS: [provinceId: string, hotspotId: string][] = [
  ["seoul", "myeongdong"],
  ["seoul", "jongno"],
  ["seoul", "jamsil"],
  ["seoul", "yeouido"],
  ["seoul", "seongsu"],
  ["seoul", "gangnam"],
  ["busan", "haeundae"],
  ["busan", "seomyeon"],
];

/**
 * 지역 검색어. "크리스마스 트리"만으로는 조명 가게·조경 업체가 주로 나와서,
 * 해마다 장식으로 유명한 백화점·축제·카페를 찾는 말을 함께 쓰고 블로그 근거로 거른다
 */
const SPOT_KEYWORDS = ["크리스마스", "빛축제", "크리스마스 마켓", "백화점", "크리스마스 카페"];
/** 데이트로 갈 만한 업종만 (축제·팝업·백화점·호텔·공원·거리·카페 등) */
const SPOT_CATEGORY = /축제|행사|팝업|백화점|쇼핑몰|복합쇼핑|아울렛|호텔|공원|광장|거리|관광|명소|테마파크|전시|카페|디저트|베이커리|타워|전망/;
/** 이름·업종에 크리스마스가 있어도 데이트 장소가 아닌 곳 */
const NOT_A_SPOT = /조명|디스플레이|기업|조경|꽃집|꽃배달|패션|도매|인테리어|소품|생활용품|제조/;
const isSpot = (p: Place) => SPOT_CATEGORY.test(p.category) && !NOT_A_SPOT.test(p.category);
const EVIDENCE: Trend = { keyword: "크리스마스", label: "크리스마스", searchTerms: ["트리", "일루미네이션", "연말"] };
const SPOTS_PER_AREA = 4;
const DINNER_PER_AREA = 3;

export type ChristmasArea = { province: Province; hotspot: Hotspot; spots: Place[]; dinner: Place[] };

export function christmasAreaRefs() {
  return AREAS.flatMap(([pid, hid]) => {
    const province = PROVINCES.find((p) => p.id === pid);
    const hotspot = province?.hotspots.find((h) => h.id === hid);
    return province && hotspot ? [{ province, hotspot }] : [];
  });
}

/** 동네 하나가 실패해도 나머지는 보여준다. 전부 실패하면 오류 → 이전에 만든 페이지 유지 (ISR) */
export async function getChristmasAreas(): Promise<ChristmasArea[]> {
  if (!isNaverSearchEnabled()) return [];
  const food = getCategory("food")!;
  const results = await Promise.allSettled(
    christmasAreaRefs().map(async ({ province, hotspot }) => {
      const query = { center: { lat: hotspot.lat, lng: hotspot.lng }, area: hotspot.name, radius: 4000, provinceId: province.id };
      const [spots, dinner] = await Promise.all([
        searchSeasonalSpots(query, SPOT_KEYWORDS, EVIDENCE, SPOTS_PER_AREA, isSpot, CHRISTMAS_REVALIDATE),
        // 저녁: 리뷰 많은 맛집 (후기 재정렬은 지역 페이지와 같은 캐시를 쓰도록 하지 않고 검색 순위 그대로)
        searchPopular(food, query, DINNER_PER_AREA, CHRISTMAS_REVALIDATE, 0),
      ]);
      return { province, hotspot, spots, dinner };
    }),
  );
  const ok = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  if (ok.length === 0 && results.length > 0) throw (results[0] as PromiseRejectedResult).reason;
  // 붙어 있는 동네(명동·종로)는 같은 명소가 겹치므로 앞 동네에 나온 곳은 뒤에서 뺀다
  const shown = new Set<string>();
  for (const area of ok) {
    area.spots = area.spots.filter((p) => !shown.has(p.id));
    area.spots.forEach((p) => shown.add(p.id));
  }
  return ok;
}

/** 11월~12월에만 홈에서 크게 보여준다 */
export function isChristmasSeason(now = new Date()) {
  const month = now.getMonth() + 1;
  return month === 11 || month === 12;
}
