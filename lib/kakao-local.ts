import "server-only";
import type { Place } from "@/lib/course/types";

type KakaoPlace = {
  id: string;
  place_name: string;
  category_name: string;
  address_name: string;
  road_address_name: string;
  x: string;
  y: string;
  distance: string;
};

type SearchOptions = {
  lat?: number;
  lng?: number;
  radius?: number;
  sort?: "accuracy" | "distance";
};

async function kakaoGet(path: string, params: Record<string, string>) {
  const restKey = process.env.KAKAO_REST_API_KEY;
  if (!restKey) {
    throw new Error("KAKAO_REST_API_KEY가 설정되지 않았습니다");
  }

  const url = new URL(`https://dapi.kakao.com/v2/local/search/${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);

  const res = await fetch(url, {
    headers: { Authorization: `KakaoAK ${restKey}` },
    next: { revalidate: 60 * 60 },
  });

  if (!res.ok) {
    throw new Error(`카카오 로컬 API 오류 (${res.status})`);
  }

  const data = (await res.json()) as { documents: KakaoPlace[] };
  return data.documents.map(toPlace);
}

function toPlace(p: KakaoPlace): Place {
  return {
    id: p.id,
    name: p.place_name,
    category: p.category_name,
    address: p.road_address_name || p.address_name,
    lat: Number(p.y),
    lng: Number(p.x),
    distance: p.distance ? Number(p.distance) : undefined,
  };
}

function locationParams({ lat, lng, radius, sort = "accuracy" }: SearchOptions) {
  const params: Record<string, string> = { sort, size: "15" };
  if (lat !== undefined && lng !== undefined) {
    params.x = String(lng);
    params.y = String(lat);
    if (radius) params.radius = String(radius);
  }
  return params;
}

/** 키워드 검색 (좌표가 있으면 해당 위치 주변을 우선) */
export function searchKeyword(query: string, options: SearchOptions = {}) {
  return kakaoGet("keyword.json", { query, ...locationParams(options) });
}

/** 카테고리 그룹 코드 검색 (CE7 카페, FD6 음식점, CT1 문화시설 등). 좌표+반경 필수 */
export function searchCategory(code: string, options: Required<Pick<SearchOptions, "lat" | "lng" | "radius">> & SearchOptions) {
  return kakaoGet("category.json", { category_group_code: code, ...locationParams(options) });
}
