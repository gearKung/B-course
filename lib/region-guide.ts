import "server-only";
import { cache } from "react";
import { getCategory, type Category, type CategoryId } from "@/lib/course/categories";
import { PROVINCES, type Hotspot, type Province } from "@/lib/course/regions";
import type { Place } from "@/lib/course/types";
import { isNaverSearchEnabled, searchPopular } from "@/lib/naver-local";

/**
 * 지역 안내 페이지(/area/서울, /area/서울/성수)의 데이터.
 * 검색 노출(SEO)과 애드센스 심사를 위해 지역마다 실제 장소 목록이 담긴 페이지를 만든다.
 */

/**
 * 페이지에 싣는 카테고리. 맛집·카페·가볼만한곳 + 실내 데이트(전시·박물관: "실내 데이트", "비오는날 데이트" 검색용).
 * 카테고리 하나당 네이버 호출 6~12회라 4개까지만.
 */
const GUIDE_CATEGORIES: CategoryId[] = ["food", "cafe", "tour", "culture"];
const PLACES_PER_SECTION = 8;
/** 각 칸 후보 중 앞쪽 몇 곳을 최근 한 달 후기 수로 다시 줄 세울지 (가게당 블로그 검색 1회, 3일 보관 — lib/naver-local.ts) */
const RERANK_POOL = 12;

/** 페이지를 다시 그리는 주기 (route의 revalidate와 맞출 것). 제목의 "이번 달"이 바뀌도록 하루 한 번 */
export const GUIDE_REVALIDATE = 86400;
/**
 * 장소 검색 결과 보관 기간. 리뷰 많은 순위는 며칠 사이 거의 안 바뀌어서 3일 (예전 1일 → 동네 페이지 약 100개를 매일 전부 다시 검색했다).
 * 페이지는 하루 한 번 다시 그리되, 보관 중인 검색 결과를 다시 쓴다. 보관이 끝나는 날이 페이지마다 흩어져 하루에 몰리지도 않는다
 */
const GUIDE_SEARCH_REVALIDATE = 3 * 86400;

export type RegionRef = { province: Province; hotspot: Hotspot | null };
export type GuideSection = { category: Category; places: Place[] };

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
 * 카테고리별 리뷰 많은 순 인기 장소. 일부 카테고리가 실패하면 빈 목록으로 두고,
 * 전부 실패하면 오류를 던져 이전에 만들어 둔 페이지를 계속 보여주게 한다 (ISR).
 */
export function getGuideSections(ref: RegionRef): Promise<GuideSection[]> {
  // 검색 결과 제목(메타데이터)과 본문이 같은 목록을 쓰므로, 한 번 그릴 때 한 번만 불러오게 지역 id로 묶는다
  return loadGuideSections(ref.province.id, ref.hotspot?.id ?? "");
}

const loadGuideSections = cache(async (provinceId: string, hotspotId: string): Promise<GuideSection[]> => {
  const ref = findRegion(provinceId, hotspotId || undefined);
  if (!ref || !isNaverSearchEnabled()) return [];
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
  // 한 카테고리라도 실패하면(초당 한도 등) 오류로 끝낸다 → 하루 갱신(ISR) 때 빈 칸이 생긴 페이지를 하루 동안 저장하지 않고
  // 전에 만든 온전한 페이지를 계속 보여준다 (처음 만드는 페이지면 다음 방문 때 다시 시도)
  const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
  if (failed) throw failed.reason;
  return categories.map((category, i) => {
    const r = results[i];
    return { category, places: r.status === "fulfilled" ? r.value : [] };
  });
});
