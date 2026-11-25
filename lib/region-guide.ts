import "server-only";
import { cache } from "react";
import { getCategory, type Category, type CategoryId } from "@/lib/course/categories";
import { PROVINCES, type Hotspot, type Province } from "@/lib/course/regions";
import type { Place, PlacePhoto } from "@/lib/course/types";
import { isNaverQuotaExhausted, isNaverSearchEnabled, NAVER_QUOTA_MESSAGE, searchPopular } from "@/lib/naver-local";
import { withPhotos } from "@/lib/place-photos";
import { sharedResult } from "@/lib/shared-result";

/**
 * 지역 안내 페이지(/area/서울, /area/서울/성수)의 데이터.
 * 검색 노출(SEO)과 애드센스 심사를 위해 지역마다 실제 장소 목록이 담긴 페이지를 만든다.
 */

/**
 * 페이지에 싣는 카테고리. 맛집·카페·가볼만한곳·야경 명소 + 실내 데이트(전시·박물관: "실내 데이트", "비오는날 데이트" 검색용).
 * 야경은 12월 "OO 야경 명소·야경 데이트" 검색용 (11/25 추가, 야경 거르는 규칙을 고친 뒤 서울 33곳·부산 24곳).
 * 카테고리 하나당 처음 만들 때 네이버 호출 20~30회(검색 6 + 후기 수 12 + 사진 8)지만 7일 보관이라 그 뒤로는 하루에 조금씩만.
 */
const GUIDE_CATEGORIES: CategoryId[] = ["food", "cafe", "tour", "night", "culture"];
const PLACES_PER_SECTION = 8;
/** 야경 칸은 이보다 적게 찾으면 싣지 않는다 (홍대처럼 야경 명소가 적은 동네에 1~2곳만 있는 빈약한 칸이 생기지 않게) */
const NIGHT_MIN_PLACES = 4;
/** 각 칸 후보 중 앞쪽 몇 곳을 최근 한 달 후기 수로 다시 줄 세울지 (가게당 블로그 검색 1회, 7일 보관 — lib/naver-local.ts) */
const RERANK_POOL = 12;

/** 페이지를 다시 그리는 주기 (route의 revalidate와 맞출 것). 제목의 "이번 달"이 바뀌도록 하루 한 번 */
export const GUIDE_REVALIDATE = 86400;
/**
 * 장소 검색 결과 보관 기간. 리뷰 많은 순위는 일주일 사이 거의 안 바뀌어서 7일 (1일 → 3일 → 7일. 하루에 쓰는 검색의 대부분이 동네 페이지라서).
 * 페이지는 하루 한 번 다시 그리되, 보관 중인 검색 결과를 다시 쓴다 → 그날은 누가 봐도 같은 화면, 네이버 검색은 일주일에 한 번.
 * 보관이 끝나는 날은 검색어마다 조금씩 흩어 놓는다 (lib/naver-local.ts spreadRevalidate)
 */
const GUIDE_SEARCH_REVALIDATE = 7 * 86400;

export type RegionRef = { province: Province; hotspot: Hotspot | null };
/** 목록의 장소: 대표 사진 한 장 (못 찾으면 null → 화면엔 업종 그림 글자) */
export type GuidePlace = Place & { photo: PlacePhoto | null };
export type GuideSection = { category: Category; places: GuidePlace[] };

export function findRegion(provinceId: string, hotspotId?: string): RegionRef | null {
  const province = PROVINCES.find((p) => p.id === provinceId);
  if (!province) return null;
  if (!hotspotId) return { province, hotspot: null };
  const hotspot = province.hotspots.find((h) => h.id === hotspotId);
  return hotspot ? { province, hotspot } : null;
}

/** "성수·서울숲" / "서울" */
export function regionName({ province, hotspot }: RegionRef) {
  return hotspot?.name ?? province.name;
}

/**
 * 사람들이 검색창에 치는 형태의 지역 이름: "성수·서울숲" → "성수 서울숲", 시·도면 "서울".
 * 제목·첫 문장에 쓴다 (가운뎃점보다 띄어쓰기가 검색어와 잘 맞는다)
 */
export function regionKeyword({ province, hotspot }: RegionRef) {
  return hotspot ? hotspot.name.replace(/·/g, " ") : province.name;
}

/** "서울 성수·서울숲" — 제목·설명용 (핫스팟 이름에 시·도가 없으니 앞에 붙인다) */
export function regionFullName({ province, hotspot }: RegionRef) {
  return hotspot ? `${province.name} ${hotspot.name}` : province.name;
}

export function regionPath({ province, hotspot }: RegionRef) {
  return hotspot ? `/area/${province.id}/${hotspot.id}` : `/area/${province.id}`;
}

/** 홈에서 이 지역을 미리 골라 둔 채로 코스 만들기 시작 */
export function regionStartPath({ province, hotspot }: RegionRef) {
  return `/?region=${province.id}${hotspot ? `.${hotspot.id}` : ""}`;
}

/**
 * 카테고리별 리뷰 많은 순 인기 장소. 한 카테고리라도 실패하면 오류를 던진다 (빈 칸이 생긴 목록을 보관하지 않게).
 * 한 번 만든 목록은 배포해도 남는 보관소에 두고 쓴다 (아래 sharedGuideSections)
 */
export function getGuideSections(ref: RegionRef): Promise<GuideSection[]> {
  // 검색 결과 제목(메타데이터)과 본문이 같은 목록을 쓰므로, 한 번 그릴 때 한 번만 불러오게 지역 id로 묶는다
  return loadGuideSections(ref.province.id, ref.hotspot?.id ?? "");
}

const loadGuideSections = cache(async (provinceId: string, hotspotId: string): Promise<GuideSection[]> => {
  if (!findRegion(provinceId, hotspotId || undefined) || !isNaverSearchEnabled()) return [];
  return (await sharedGuideSections(provinceId, hotspotId)).value;
});

async function computeGuideSections(provinceId: string, hotspotId: string): Promise<GuideSection[]> {
  const ref = findRegion(provinceId, hotspotId || undefined);
  if (!ref) return [];
  // 오늘 한도를 이미 다 썼으면 검색을 시작하지 않는다 (보관된 목록이 있으면 그걸 쓰고, 없으면 바로 실패).
  // 실패한 페이지는 저장되지 않아 새로고침할 때마다 다시 그리는데, 그때마다 검색 90여 번을 다시 부르던 것을 막는다
  if (isNaverQuotaExhausted()) throw new Error(NAVER_QUOTA_MESSAGE);
  const center = ref.hotspot ?? ref.province;
  const query = {
    center: { lat: center.lat, lng: center.lng },
    area: regionName(ref),
    radius: ref.hotspot ? (ref.hotspot.radius ?? 5000) : 30000,
    provinceId: ref.province.id,
  };

  const categories = GUIDE_CATEGORIES.map((id) => getCategory(id)!);
  const results = await Promise.allSettled(
    categories.map((category) => searchPopular(category, query, PLACES_PER_SECTION, GUIDE_SEARCH_REVALIDATE, RERANK_POOL)),
  );
  // 한 카테고리라도 실패하면(초당 한도 등) 오류로 끝낸다 → 빈 칸이 생긴 목록을 보관하지 않고 예전 목록을 계속 쓴다
  // (처음 만드는 동네면 다음 방문 때 다시 시도)
  const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
  if (failed) throw failed.reason;
  // 장소마다 대표 사진 한 장 (글자 목록만 있으면 처음 들어온 사람이 금방 나가서). 사진 검색 결과는 7일 보관 (lib/naver-local.ts)
  // 칸마다 차례로 — 한꺼번에 32곳을 부르면 초당 한도에 걸린다 (withPhotos 안에서도 3곳씩)
  const sections: GuideSection[] = [];
  for (const [i, category] of categories.entries()) {
    const r = results[i];
    const places = r.status === "fulfilled" ? r.value : [];
    // 야경 명소가 적은 동네는 칸을 빼고 사진도 찾지 않는다
    if (category.id === "night" && places.length < NIGHT_MIN_PLACES) continue;
    sections.push({ category, places: await withPhotos(places) });
  }
  // 사진을 찾는 도중 하루 한도가 바닥났으면 사진이 빠진 목록이라 보관하지 않는다 (예전 목록을 계속 쓴다)
  if (isNaverQuotaExhausted()) throw new Error(NAVER_QUOTA_MESSAGE);
  return sections;
}

/**
 * 계산한 목록을 통째로 Upstash 저장소에 30일 남겨 둔다 (lib/shared-result.ts). 이 보관은 배포해도 남는다.
 * - 배포하면 페이지 저장분이 비어서 동네 페이지 138개를 다시 그려야 하는데, 이때 네이버를 다시 부르지 않고 보관된 목록으로 바로 그린다.
 *   (11/23: 배포 직후 하루 한도가 바닥나자 처음 그리는 동네 페이지가 15초 넘게 걸린 뒤 오류(500)로 떴다)
 * - 하루가 지나면 보관된 목록으로 그리고 뒤에서 새로 계산한다. 실패하면(한도 초과 등) 예전 목록을 그대로 쓴다.
 * - 새로 계산할 땐 검색 결과(7일)·사진(7일) 보관을 다시 써서, 바뀐 검색만 네이버를 부른다.
 *   (예전 Next.js 보관(unstable_cache) 안에선 검색이 하나씩 보관되지 않아 하루마다 검색 90여 번을 전부 새로 했다)
 * 목록을 만드는 방식을 바꾸면 이름 끝 번호를 올려 예전 목록을 버린다 (v2: 장소 사진 추가, v3: 야경 명소 칸 추가 —
 * 다른 칸의 검색·사진은 7일 보관이 그대로 남아 있어 다시 만들 때 야경 검색만 새로 한다)
 */
const sharedGuideSections = sharedResult({
  name: "region-guide-sections-v3",
  fresh: GUIDE_REVALIDATE,
  keep: 30 * 86400,
  compute: computeGuideSections,
});
