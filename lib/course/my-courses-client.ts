import { LOGIN_HINT_COOKIE, type MyCourseDetail, type MyCourseSummary, type SyncResult } from "@/lib/my-courses";
import type { RegionSelection } from "./types";

/**
 * 화면에서 계정의 내 코스를 부르는 함수 (서버: app/api/my/courses).
 * 로그인했는지는 화면에서 읽을 수 있는 표시 쿠키(bc_li)로 먼저 짐작하고, 서버가 401을 주면 표시를 지운다
 */

const HINT_DAYS = 30;

/** 로그인 표시가 있는지 (있으면 계정의 내 코스를 쓴다) */
export function hasLoginHint() {
  return typeof document !== "undefined" && document.cookie.split("; ").includes(`${LOGIN_HINT_COOKIE}=1`);
}

/** 로그인했는지 알게 됐을 때 표시를 맞춘다 (서버가 로그인 쿠키를 확인한 화면에서만 부른다) */
export function setLoginHint(on: boolean) {
  if (typeof document === "undefined" || hasLoginHint() === on) return;
  document.cookie = on ? `${LOGIN_HINT_COOKIE}=1; Path=/; Max-Age=${HINT_DAYS * 86400}; SameSite=Lax` : `${LOGIN_HINT_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
}

/** 로그인이 풀려서(30일 지남·로그아웃) 계정에 저장할 수 없을 때 */
export class NeedLogin extends Error {}

async function call<T>(url: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(url, {
    method: init.method ?? "GET",
    cache: "no-store",
    ...(init.body !== undefined ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(init.body) } : {}),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (res.status === 401) {
    setLoginHint(false);
    throw new NeedLogin(data.error ?? "카카오나 네이버로 로그인해 주세요");
  }
  if (!res.ok) throw new Error(data.error ?? "잠시 후 다시 시도해 주세요");
  return data;
}

const path = (id: string) => `/api/my/courses/${encodeURIComponent(id)}`;

/** 공개 설정 창에서 보내는 값 */
export type ShareRequest = {
  enabled: boolean;
  settings?: { title: string; theme: string; coverPlaceId: string | null; includeMemos: boolean; includeTimes: boolean };
  displayName?: string;
};

export const myCourses = {
  list: () => call<{ courses: MyCourseSummary[] }>("/api/my/courses").then((r) => r.courses),
  get: (id: string) => call<{ course: MyCourseDetail }>(path(id)).then((r) => r.course),
  save: (id: string, data: string, region: RegionSelection) => call<{ course: MyCourseSummary; sync: SyncResult }>(path(id), { method: "PUT", body: { data, region } }),
  remove: (id: string) => call<{ ok: true }>(path(id), { method: "DELETE" }),
  share: (id: string, body: ShareRequest) => call<{ course: MyCourseSummary }>(`${path(id)}/share`, { method: "PUT", body }).then((r) => r.course),
  /** 이 브라우저에 저장한 코스를 계정으로 옮긴다. 옮긴(또는 이미 있던) 코스 id */
  importLocal: (courses: { id: string; data: string; region: RegionSelection; savedAt: number }[]) =>
    call<{ moved: string[] }>("/api/my/courses", { method: "POST", body: { courses } }).then((r) => r.moved),
};
