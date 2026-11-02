import type { LatLng } from "./types";

export type Hotspot = LatLng & {
  id: string;
  name: string;
};

export type Province = LatLng & {
  id: string;
  name: string;
  hotspots: Hotspot[];
};

/** 1단계 광역시/도 → 2단계 핫스팟/권역. 좌표는 검색 기준점(대략적 중심) */
export const PROVINCES: Province[] = [
  {
    id: "seoul",
    name: "서울",
    lat: 37.5665,
    lng: 126.978,
    hotspots: [
      { id: "yeouido", name: "여의도·영등포", lat: 37.5219, lng: 126.9245 },
      { id: "hongdae", name: "홍대·연남", lat: 37.5563, lng: 126.9226 },
      { id: "gangnam", name: "강남·서초", lat: 37.4979, lng: 127.0276 },
      { id: "seongsu", name: "성수·서울숲", lat: 37.5446, lng: 127.0559 },
      { id: "jongno", name: "종로·을지로", lat: 37.5663, lng: 126.9819 },
      { id: "myeongdong", name: "명동·남산", lat: 37.5636, lng: 126.9869 },
      { id: "itaewon", name: "이태원·한남", lat: 37.5347, lng: 126.9945 },
      { id: "jamsil", name: "잠실·송파", lat: 37.5133, lng: 127.1001 },
    ],
  },
  {
    id: "gyeonggi",
    name: "경기",
    lat: 37.2752,
    lng: 127.0095,
    hotspots: [
      { id: "pangyo", name: "판교·정자", lat: 37.3948, lng: 127.1112 },
      { id: "suwon", name: "수원 행궁동", lat: 37.2828, lng: 127.0143 },
      { id: "gwanggyo", name: "광교", lat: 37.2856, lng: 127.0571 },
      { id: "ilsan", name: "일산", lat: 37.6595, lng: 126.7733 },
      { id: "hanam", name: "하남 미사", lat: 37.5453, lng: 127.2239 },
    ],
  },
  {
    id: "incheon",
    name: "인천",
    lat: 37.4563,
    lng: 126.7052,
    hotspots: [
      { id: "songdo", name: "송도 센트럴파크", lat: 37.3925, lng: 126.6392 },
      { id: "wolmido", name: "월미도·차이나타운", lat: 37.4757, lng: 126.6176 },
      { id: "bupyeong", name: "부평", lat: 37.4895, lng: 126.7245 },
    ],
  },
  {
    id: "busan",
    name: "부산",
    lat: 35.1796,
    lng: 129.0756,
    hotspots: [
      { id: "haeundae", name: "해운대", lat: 35.1587, lng: 129.1604 },
      { id: "gwangalli", name: "광안리", lat: 35.1532, lng: 129.1187 },
      { id: "seomyeon", name: "서면", lat: 35.1578, lng: 129.06 },
      { id: "nampo", name: "남포·자갈치", lat: 35.0977, lng: 129.0285 },
    ],
  },
  {
    id: "daegu",
    name: "대구",
    lat: 35.8714,
    lng: 128.6014,
    hotspots: [
      { id: "dongseongro", name: "동성로", lat: 35.869, lng: 128.5951 },
      { id: "suseongmot", name: "수성못", lat: 35.8285, lng: 128.6176 },
    ],
  },
  {
    id: "daejeon",
    name: "대전",
    lat: 36.3504,
    lng: 127.3845,
    hotspots: [
      { id: "dunsan", name: "둔산", lat: 36.3515, lng: 127.3786 },
      { id: "eunhaeng", name: "은행동·성심당", lat: 36.3286, lng: 127.428 },
    ],
  },
  {
    id: "gwangju",
    name: "광주",
    lat: 35.1595,
    lng: 126.8526,
    hotspots: [{ id: "chungjang", name: "충장로·동명동", lat: 35.149, lng: 126.9166 }],
  },
  {
    id: "jeju",
    name: "제주",
    lat: 33.4996,
    lng: 126.5312,
    hotspots: [
      { id: "jejusi", name: "제주시", lat: 33.4996, lng: 126.5312 },
      { id: "seogwipo", name: "서귀포", lat: 33.2541, lng: 126.56 },
    ],
  },
];

/** 현재 지역 선택의 검색 기준점 (핫스팟 > 광역시/도 순) */
export function resolveRegionCenter(provinceId: string, hotspotId: string | null): Hotspot | Province {
  const province = PROVINCES.find((p) => p.id === provinceId) ?? PROVINCES[0];
  const hotspot = province.hotspots.find((h) => h.id === hotspotId);
  return hotspot ?? province;
}
