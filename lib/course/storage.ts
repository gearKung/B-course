import { decodeCourse, encodeCourse } from "./share";
import type { CourseSnapshot, RegionSelection } from "./types";

/**
 * 브라우저 저장소(localStorage)에 코스를 보관한다. 서버/DB 없이 이 기기·브라우저에만 남는다.
 * - draft: 만들던 코스 자동 저장 (새로고침·탭 닫기 후 복원)
 * - saved: 사용자가 "내 코스에 저장"한 목록 (로그인 안 했을 때. 로그인하면 계정에 저장한다: lib/course/my-courses-client.ts)
 * 코스 본문은 공유 링크와 같은 포맷(encodeCourse)으로 담아, 깨진 데이터는 decodeCourse에서 걸러진다.
 */
const DRAFT_KEY = "bcourse:draft:v1";
/** "내 코스" 화면(/my)에서 저장한 코스를 열 때 홈 주소에 붙이는 이름 (/?saved=코스id) */
export const OPEN_SAVED_PARAM = "saved";
const SAVED_KEY = "bcourse:saved:v1";
export const MAX_SAVED = 30;

type CourseBody = CourseSnapshot;

type StoredCourse = { data: string; region: RegionSelection; savedAt: number };
export type SavedCourseEntry = StoredCourse & { id: string; title: string; placeNames: string[] };

export type RestoredCourse = { course: CourseBody; region: RegionSelection; savedAt: number; savedId: string | null };
/** savedData: 연결된 내 코스를 마지막으로 저장·불러온 때의 내용 (계정에 저장한 코스는 이 브라우저 목록에 없어서 같이 적어 둔다) */
type StoredDraft = StoredCourse & { savedId?: string | null; savedData?: string | null };
export type RestoredDraft = RestoredCourse & { savedData: string | null };

// 시크릿 모드·저장소 차단·용량 초과에서도 앱이 멈추지 않도록 모든 접근을 감싼다
function read<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function isRegion(value: unknown): value is RegionSelection {
  const r = value as RegionSelection | null;
  return typeof r?.provinceId === "string" && (r.hotspotId === null || typeof r.hotspotId === "string");
}

function restore(stored: StoredDraft | null, savedId: string | null = null): RestoredCourse | null {
  if (!stored || typeof stored.data !== "string" || !isRegion(stored.region)) return null;
  const course = decodeCourse(stored.data);
  return course ? { course, region: stored.region, savedAt: Number(stored.savedAt) || 0, savedId } : null;
}

function placeNames(course: CourseBody) {
  return course.stops.flatMap((s) => (s.place ? [s.place.name] : []));
}

/* ---------- 자동 저장(draft) ---------- */

export function loadDraft(): RestoredDraft | null {
  const stored = read<StoredDraft>(DRAFT_KEY);
  const savedId = typeof stored?.savedId === "string" ? stored.savedId : null;
  // 마지막으로 저장한 내용: 적어 둔 게 없으면(예전 자동 저장) 이 브라우저 목록에서 찾는다
  const savedData = typeof stored?.savedData === "string" ? stored.savedData : savedId ? (listSaved().find((e) => e.id === savedId)?.data ?? null) : null;
  const restored = restore(stored, savedId);
  return restored && restored.course.stops.length > 0 ? { ...restored, savedData } : null;
}

/**
 * savedId: 이 draft가 "내 코스"의 어느 항목에서 왔는지 (다시 저장할 때 새로 만들지 않고 덮어쓰기).
 * savedData: 그 내 코스를 마지막으로 저장·불러온 때의 내용 (저장 안 한 내용이 있는지 알려고).
 * 빈 코스면 draft를 지운다 (초기화 후 새로고침 시 예전 코스가 되살아나지 않게)
 */
export function saveDraft(course: CourseBody, region: RegionSelection, savedId: string | null, savedData: string | null = null) {
  if (course.stops.length === 0 && !course.title) return write(DRAFT_KEY, null);
  return write(DRAFT_KEY, { data: encodeCourse(course), region, savedAt: Date.now(), savedId, savedData } satisfies StoredDraft);
}

/** 만들던 코스에 아직 "내 코스"에 저장하지 않은 내용이 있는지 (장소가 하나라도 있을 때만) */
export function hasUnsavedDraft() {
  const draft = loadDraft();
  if (!draft || !draft.course.stops.some((s) => s.place)) return false;
  return draft.savedData !== encodeCourse(draft.course);
}

/** 새 내 코스 id (이 브라우저·계정 모두 같은 모양: "c" + 글자·숫자) */
export function newSavedId() {
  return `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6).padEnd(4, "0")}`;
}

/* ---------- 내 코스(saved) ---------- */

export function listSaved(): SavedCourseEntry[] {
  const list = read<SavedCourseEntry[]>(SAVED_KEY);
  return Array.isArray(list) ? list.filter((e) => typeof e?.id === "string" && typeof e.data === "string") : [];
}

export function loadSaved(id: string): RestoredCourse | null {
  return restore(listSaved().find((e) => e.id === id) ?? null, id);
}

/** id가 있으면 그 코스를 덮어쓰고, 없으면 새로 추가한다. 최신 저장이 맨 위. 저장된 id 반환 (실패 시 null) */
export function upsertSaved(course: CourseBody, region: RegionSelection, id?: string | null): string | null {
  const entryId = id ?? newSavedId();
  const names = placeNames(course);
  const entry: SavedCourseEntry = {
    id: entryId,
    title: course.title || `${names[0] ?? "새"} 코스`,
    placeNames: names,
    data: encodeCourse(course),
    region,
    savedAt: Date.now(),
  };
  const rest = listSaved().filter((e) => e.id !== entryId);
  return write(SAVED_KEY, [entry, ...rest].slice(0, MAX_SAVED)) ? entryId : null;
}

export function removeSaved(id: string) {
  write(
    SAVED_KEY,
    listSaved().filter((e) => e.id !== id),
  );
}
