import { NextRequest, NextResponse } from "next/server";
import { SEOUL_AREAS } from "@/lib/seoul-areas";

const MOOD_QUERIES: Record<string, string[]> = {
  couple: ["분위기 좋은 맛집", "카페", "바"],
  friend: ["맛집", "술집", "카페"],
  team: ["회식 맛집", "술집", "노래방"],
  etc: ["맛집", "카페", "술집"],
};

type KakaoPlace = {
  id: string;
  place_name: string;
  category_name: string;
  address_name: string;
  road_address_name: string;
  place_url: string;
  x: string;
  y: string;
  distance: string;
};

async function searchPlace(query: string, lat: number, lng: number) {
  const restKey = process.env.KAKAO_REST_API_KEY;
  if (!restKey) {
    throw new Error("KAKAO_REST_API_KEY가 설정되지 않았습니다");
  }

  const url = new URL("https://dapi.kakao.com/v2/local/search/keyword.php");
  url.searchParams.set("query", query);
  url.searchParams.set("x", String(lng));
  url.searchParams.set("y", String(lat));
  url.searchParams.set("radius", "1500");
  url.searchParams.set("sort", "distance");

  const res = await fetch(url, {
    headers: { Authorization: `KakaoAK ${restKey}` },
  });

  if (!res.ok) {
    throw new Error(`카카오 로컬 API 오류 (${res.status})`);
  }

  const data = (await res.json()) as { documents: KakaoPlace[] };
  return data.documents;
}

export async function POST(req: NextRequest) {
  const { area, mood } = await req.json();

  const areaInfo = SEOUL_AREAS.find((a) => a.name === area);
  if (!areaInfo) {
    return NextResponse.json({ error: "알 수 없는 지역입니다" }, { status: 400 });
  }

  const queries = MOOD_QUERIES[mood] ?? MOOD_QUERIES.etc;

  try {
    const usedIds = new Set<string>();
    const stops = [];

    for (const query of queries) {
      const results = await searchPlace(query, areaInfo.lat, areaInfo.lng);
      const pick = results.find((p) => !usedIds.has(p.id));
      if (!pick) continue;

      usedIds.add(pick.id);
      stops.push({
        category: query,
        name: pick.place_name,
        address: pick.road_address_name || pick.address_name,
        lat: Number(pick.y),
        lng: Number(pick.x),
        url: pick.place_url,
        distance: Number(pick.distance),
      });
    }

    return NextResponse.json({ area: areaInfo.name, stops });
  } catch (err) {
    const message = err instanceof Error ? err.message : "코스를 불러오지 못했습니다";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
