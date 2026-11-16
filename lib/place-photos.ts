import "server-only";
import type { Place, PlacePhoto } from "@/lib/course/types";
import { searchPlacePhotos } from "@/lib/naver-local";

/** 사진 한 장이 붙은 장소 (못 찾으면 null → 화면엔 그림 글자) */
export type PhotoPlace = Place & { photo: PlacePhoto | null };

/** 한 번에 찾는 사진 수. 한꺼번에 부르면 네이버 초당 한도에 걸려서 3곳씩 */
const PHOTO_CONCURRENCY = 3;

/**
 * 장소마다 대표 사진 한 장 (하루 캐시). find를 넘기면 그 방법으로 찾는다 (예: 크리스마스 명소는 "이름 + 크리스마스" 사진).
 * 사진 검색이 실패해도 장소는 그대로 두고 사진만 비운다
 */
export async function withPhotos<T extends Place>(
  places: T[],
  find: (place: T) => Promise<PlacePhoto[]> = (p) => searchPlacePhotos(p.name, p.address),
): Promise<(T & { photo: PlacePhoto | null })[]> {
  const out: (T & { photo: PlacePhoto | null })[] = [];
  for (let i = 0; i < places.length; i += PHOTO_CONCURRENCY) {
    const chunk = places.slice(i, i + PHOTO_CONCURRENCY);
    const photos = await Promise.all(chunk.map((p) => find(p).catch(() => [])));
    out.push(...chunk.map((p, j) => ({ ...p, photo: photos[j][0] ?? null })));
  }
  return out;
}
