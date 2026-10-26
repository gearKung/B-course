import type { CategoryId } from "./categories";

export type LatLng = {
  lat: number;
  lng: number;
};

export type Place = LatLng & {
  id: string;
  name: string;
  /** 원본 카테고리 문자열 (예: "음식점 > 카페") */
  category: string;
  address: string;
  /** 기준점으로부터의 거리(m). 추천 목록에서만 채워짐 */
  distance?: number;
};

/** 코스의 한 칸. place가 null이면 아직 장소를 고르지 않은 빈 슬롯 */
export type CourseStop = {
  key: string;
  place: Place | null;
  categoryId: CategoryId | null;
  memo: string;
};

export type RegionSelection = {
  provinceId: string;
  hotspotId: string | null;
};

export type RadiusMeters = 1000 | 2000 | 3000;

export type CourseState = {
  title: string;
  region: RegionSelection;
  /** 앵커(메인 장소)로 등록된 stop의 key */
  anchorKey: string | null;
  /** 방문 순서대로 정렬된 코스 */
  stops: CourseStop[];
  /** 장소 추천 패널이 열려있는 슬롯 */
  activeSlotKey: string | null;
  /** 지도에서 포커스된 stop (panTo + 인포윈도우) */
  focusedKey: string | null;
  radius: RadiusMeters;
};

export type CourseAction =
  | { type: "setTitle"; title: string }
  | { type: "setRegion"; region: RegionSelection }
  | { type: "setAnchor"; place: Place }
  | { type: "addSlot"; position: "before" | "after" }
  | { type: "removeStop"; key: string }
  | { type: "moveStop"; from: number; to: number }
  | { type: "fillSlot"; key: string; place: Place }
  | { type: "clearSlot"; key: string }
  | { type: "setSlotCategory"; key: string; categoryId: CategoryId }
  | { type: "setMemo"; key: string; memo: string }
  | { type: "openSlot"; key: string | null }
  | { type: "focusStop"; key: string | null }
  | { type: "setRadius"; radius: RadiusMeters }
  | { type: "load"; course: Pick<CourseState, "title" | "stops" | "anchorKey"> }
  | { type: "reset" };
