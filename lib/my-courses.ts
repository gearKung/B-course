import type { CommunityTheme } from "@/lib/community";
import type { CourseSnapshot, RegionSelection } from "@/lib/course/types";

/**
 * 내 코스 (로그인하면 계정에 저장). 코스마다 모두의 코스에 공개할지(켜기·끄기)와 공개 범위(메모·시간표 등)를 언제든 바꾼다.
 * 공개 중인 코스를 고쳐 저장하면 모두의 코스에 보이는 내용도 같이 바뀐다.
 * 화면·서버가 같이 쓰는 모양 (저장은 lib/my-courses-store.ts, 로그인 안 했을 때는 이 브라우저에 저장: lib/course/storage.ts)
 */

/** 계정에 저장할 수 있는 코스 수 */
export const MY_COURSES_MAX = 50;

/** 공개 범위: 모두의 코스에 무엇을 보여 줄지 */
export type ShareSettings = {
  /** 모두의 코스에 보이는 코스 이름 */
  title: string;
  theme: CommunityTheme;
  /** 대표 사진으로 쓸 장소 (없으면 사진이 있는 첫 장소) */
  coverPlaceId: string | null;
  /** 장소 메모도 보여 주기 (기본은 끔: 예약자 이름·연락처가 들어가기 쉬워서) */
  includeMemos: boolean;
  /** 시간표(몇 시에 어디)도 보여 주기 */
  includeTimes: boolean;
};

/** public: 공개 중 / private: 공개를 꺼 둠 / reported: 신고가 쌓여 숨겨짐 */
export type ShareStatus = "public" | "private" | "reported";

export type MyCourseShare = {
  postId: string;
  status: ShareStatus;
  views: number;
  settings: ShareSettings;
  /** 마지막으로 저장한 내용을 공개된 코스에 반영하지 못한 이유 (빈 칸이 생김 등). null이면 공개된 코스도 최신 */
  syncError: string | null;
};

/** 내 코스 한 칸 (코스 본문은 빼고) */
export type MyCourseSummary = {
  id: string;
  title: string;
  placeNames: string[];
  savedAt: number;
  region: RegionSelection;
  share: MyCourseShare | null;
  /** 지금 내용으로는 공개할 수 없는 이유 (장소가 1곳뿐, 빈 칸이 있음). 공개할 수 있으면 null */
  blocked: string | null;
};

/** 코스 본문(공유 링크와 같은 모양, 메모·시간 포함)까지 */
export type MyCourseDetail = MyCourseSummary & { data: string };

/** 저장하면서 공개된 코스에도 반영했는지: none 공개 안 함 / ok 반영함 / failed 못 함(error에 이유) */
export type SyncResult = { status: "none" | "ok" | "failed"; error?: string };

/** 모두의 코스에 공개할 수 없는 이유 (장소가 모자람·빈 칸). 공개할 수 있으면 null. 화면에서 스위치를 막을 때도 쓴다 */
export function shareBlocker(course: Pick<CourseSnapshot, "stops">): string | null {
  const places = course.stops.filter((s) => s.place).length;
  if (places < 2) return "장소를 2곳 이상 담아야 공개할 수 있어요";
  // 완성된 코스만: 장소를 정하지 않은 칸(☕ 카페 비워 둠, 빈 숙소 칸)이 있으면 공개할 수 없다
  const empty = course.stops.length - places;
  if (empty > 0) return `빈 칸 ${empty}개를 채워야 공개할 수 있어요`;
  return null;
}

/** 내 코스 id ("c" + 글자·숫자). 이 브라우저에 저장한 코스와 같은 모양이라 계정으로 옮겨도 id가 그대로다 */
export const isMyCourseId = (id: unknown): id is string => typeof id === "string" && /^c[a-z0-9]{4,24}$/.test(id);

/**
 * 로그인했는지 화면에서 미리 알 수 있게 남기는 표시 ("1"). 로그인 정보 자체는 화면에서 읽을 수 없는 쿠키에 있다.
 * 이 표시가 있을 때만 코스 만들기 화면이 계정의 내 코스를 불러온다 (로그인 안 한 사람은 서버에 묻지 않게)
 */
export const LOGIN_HINT_COOKIE = "bc_li";
