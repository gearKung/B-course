import { loadNaverSdk } from "@/lib/naver-sdk";
import { distanceMeters } from "./geo";
import type { LatLng, Place } from "./types";

export type GeocodedPlace = Place & {
  /** 주소에 연결된 건물명 (예: "파크원"). 없으면 null */
  buildingName: string | null;
};

function toPlace(address: naver.maps.Service.Address, center: LatLng | null): GeocodedPlace {
  const lat = Number(address.y);
  const lng = Number(address.x);
  const buildingName = address.addressElements.find((e) => e.types.includes("BUILDING_NAME"))?.longName || null;
  const fullAddress = address.roadAddress || address.jibunAddress;
  return {
    id: `g${address.x},${address.y}`,
    name: buildingName ?? fullAddress,
    category: buildingName ? "건물" : "주소",
    address: fullAddress,
    lat,
    lng,
    distance: center ? distanceMeters(center, { lat, lng }) : undefined,
    buildingName,
  };
}

/**
 * 네이버 지도 SDK Geocoder로 주소 검색 (NEXT_PUBLIC_NAVER_MAP_CLIENT_ID만 사용).
 * 도로명/지번 주소만 인식하며 상호명·업종 검색은 지원하지 않는다.
 * center를 주면 그 좌표에서 가까운 순으로 정렬된다.
 */
export async function geocodePlaces(query: string, center: LatLng | null): Promise<GeocodedPlace[]> {
  const clientId = process.env.NEXT_PUBLIC_NAVER_MAP_CLIENT_ID;
  if (!clientId) throw new Error("NEXT_PUBLIC_NAVER_MAP_CLIENT_ID가 설정되지 않았습니다");

  const maps = await loadNaverSdk(clientId);
  if (!("Service" in maps)) throw new Error("네이버 지도 Geocoder 모듈을 불러오지 못했습니다");

  return new Promise((resolve, reject) => {
    const options = center ? { query, count: 10, coordinate: `${center.lng},${center.lat}` } : { query, count: 10 };
    maps.Service.geocode(options, (status, response) => {
      if (status !== maps.Service.Status.OK) {
        reject(new Error("주소 검색에 실패했어요. NCP 콘솔의 Maps Application에서 Geocoding이 선택되어 있는지 확인해주세요"));
        return;
      }
      resolve(response.v2.addresses.map((a) => toPlace(a, center)));
    });
  });
}
