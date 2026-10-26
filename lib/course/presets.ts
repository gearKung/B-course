import type { CategoryId } from "./categories";
import { newStopKey } from "./reducer";
import type { CourseState, Place } from "./types";

/**
 * 원클릭 시즌 템플릿.
 * 랜드마크는 고정 장소로, 취향이 갈리는 식당/카페 등은 카테고리만 지정된 빈 슬롯으로 두어
 * 불러온 뒤 바로 주변 추천에서 골라 채우도록 한다.
 */
type PresetStop =
  | { place: Place; categoryId?: CategoryId; memo?: string; anchor?: boolean }
  | { place?: undefined; categoryId: CategoryId; memo?: string };

export type CoursePreset = {
  id: string;
  title: string;
  description: string;
  emoji: string;
  provinceId: string;
  stops: PresetStop[];
};

const landmark = (id: string, name: string, lat: number, lng: number, category: string, address: string): Place => ({
  id: `preset:${id}`,
  name,
  lat,
  lng,
  category,
  address,
});

export const PRESETS: CoursePreset[] = [
  {
    id: "xmas-tree-myeongdong",
    title: "연말 크리스마스 트리 투어",
    description: "명동 백화점 미디어파사드부터 청계천 불빛까지 걸어서 도는 코스",
    emoji: "🎄",
    provinceId: "seoul",
    stops: [
      { categoryId: "cafe", memo: "따뜻한 음료로 출발" },
      {
        place: landmark("shinsegae-main", "신세계백화점 본점", 37.5609, 126.981, "쇼핑 > 백화점", "서울 중구 소공로 63"),
        memo: "외벽 미디어파사드 감상",
        anchor: true,
      },
      { place: landmark("lotte-main", "롯데백화점 본점", 37.5647, 126.9817, "쇼핑 > 백화점", "서울 중구 남대문로 81") },
      { place: landmark("cheonggye-plaza", "청계광장", 37.5694, 126.9789, "여행 > 공원", "서울 종로구 서린동 14"), categoryId: "park" },
      { categoryId: "food", memo: "을지로·종각 쪽 저녁" },
    ],
  },
  {
    id: "xmas-thehyundai",
    title: "더현대 서울 크리스마스 마켓",
    description: "더현대 크리스마스 빌리지 후 여의도 한강 야경까지",
    emoji: "🎁",
    provinceId: "seoul",
    stops: [
      {
        place: landmark("thehyundai-seoul", "더현대 서울", 37.5259, 126.9284, "쇼핑 > 백화점", "서울 영등포구 여의대로 108"),
        memo: "크리스마스 빌리지 사전 예약 확인",
        anchor: true,
      },
      { categoryId: "food" },
      { place: landmark("yeouido-hangang", "여의도한강공원", 37.5284, 126.9327, "여행 > 공원", "서울 영등포구 여의동로 330"), categoryId: "park" },
    ],
  },
  {
    id: "wine-dining-namsan",
    title: "분위기 좋은 연말 와인 다이닝",
    description: "한남·이태원 다이닝 → 와인바 → 남산 야경으로 마무리",
    emoji: "🍷",
    provinceId: "seoul",
    stops: [
      { categoryId: "food", memo: "연말엔 2~3주 전 예약 필수" },
      { categoryId: "bar" },
      {
        place: landmark("n-seoul-tower", "남산서울타워", 37.5512, 126.9882, "여행 > 전망대", "서울 용산구 남산공원길 105"),
        categoryId: "night",
        anchor: true,
      },
    ],
  },
  {
    id: "busan-gwangalli-night",
    title: "부산 광안리 연말 야경",
    description: "광안대교 야경을 중심으로 바다 앞 카페와 저녁",
    emoji: "🌉",
    provinceId: "busan",
    stops: [
      { categoryId: "cafe" },
      {
        place: landmark("gwangalli-beach", "광안리해수욕장", 35.1532, 129.1187, "여행 > 해수욕장", "부산 수영구 광안해변로 219"),
        categoryId: "night",
        anchor: true,
      },
      { categoryId: "food" },
    ],
  },
];

export function instantiatePreset(preset: CoursePreset): Pick<CourseState, "title" | "stops" | "anchorKey"> {
  let anchorKey: string | null = null;
  const stops = preset.stops.map((p) => {
    const key = newStopKey();
    if (p.place && p.anchor) anchorKey = key;
    return { key, place: p.place ?? null, categoryId: p.categoryId ?? null, memo: p.memo ?? "" };
  });
  return { title: preset.title, stops, anchorKey };
}
