import { isCategoryId } from "./categories";
import { newStopKey } from "./reducer";
import type { CourseState, CourseStop } from "./types";

/**
 * 코스 ⇄ URL 파라미터(`?c=`) 인코딩.
 * DB 없이 링크만으로 코스를 복원할 수 있도록 장소 정보를 압축된 튜플 배열로 담아 base64url로 인코딩한다.
 *
 * v1 포맷: { v: 1, t: 제목, a: 앵커 index, s: StopTuple[] }
 *   채워진 stop: [id, name, lat, lng, categoryId, memo, category, address]
 *   빈 슬롯:     [null, categoryId, memo]
 */
type FilledTuple = [string, string, number, number, string, string, string, string];
type EmptyTuple = [null, string, string];
type Payload = { v: 1; t: string; a: number; s: (FilledTuple | EmptyTuple)[] };

export const SHARE_PARAM = "c";

type SharedCourse = Pick<CourseState, "title" | "stops" | "anchorKey">;

function toBase64Url(text: string) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  bytes.forEach((b) => (binary += String.fromCharCode(b)));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(encoded: string) {
  const binary = atob(encoded.replace(/-/g, "+").replace(/_/g, "/"));
  return new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

export function encodeCourse(course: SharedCourse): string {
  const payload: Payload = {
    v: 1,
    t: course.title,
    a: course.stops.findIndex((s) => s.key === course.anchorKey),
    s: course.stops.map((s) =>
      s.place
        ? [s.place.id, s.place.name, round6(s.place.lat), round6(s.place.lng), s.categoryId ?? "", s.memo, s.place.category, s.place.address]
        : [null, s.categoryId ?? "", s.memo],
    ),
  };
  return toBase64Url(JSON.stringify(payload));
}

/** 잘못된 링크면 null */
export function decodeCourse(encoded: string): SharedCourse | null {
  try {
    const payload = JSON.parse(fromBase64Url(encoded)) as Payload;
    if (payload?.v !== 1 || !Array.isArray(payload.s)) return null;

    const stops: CourseStop[] = payload.s.slice(0, 20).map((tuple) => {
      if (tuple[0] === null) {
        const [, categoryId, memo] = tuple;
        return { key: newStopKey(), place: null, categoryId: isCategoryId(categoryId) ? categoryId : null, memo: String(memo ?? "") };
      }
      const [id, name, lat, lng, categoryId, memo, category, address] = tuple;
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw new Error("invalid coords");
      return {
        key: newStopKey(),
        place: { id: String(id), name: String(name), lat, lng, category: String(category ?? ""), address: String(address ?? "") },
        categoryId: isCategoryId(categoryId) ? categoryId : null,
        memo: String(memo ?? ""),
      };
    });

    return { title: String(payload.t ?? ""), stops, anchorKey: stops[payload.a]?.key ?? null };
  } catch {
    return null;
  }
}

export function buildShareUrl(origin: string, course: SharedCourse) {
  const url = new URL("/", origin);
  url.searchParams.set(SHARE_PARAM, encodeCourse(course));
  return url.toString();
}
