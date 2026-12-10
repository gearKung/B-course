/**
 * 코스 날짜 "YYYY-MM-DD" (한국 날짜).
 * 날짜를 고르면 영업시간 경고가 그날 요일(월요일 휴관 등)·해 지는 시각으로 바뀌고, 공유 링크·저장에도 같이 담긴다.
 * 안 고르면 null → 영업시간은 "오늘" 기준으로 본다.
 * 날짜 계산은 모두 UTC 자정 기준 숫자로 해서, 보는 사람 컴퓨터의 시간대와 상관없이 같은 요일이 나온다.
 */
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;
const DAY_MS = 86_400_000;
const KST_OFFSET_MS = 9 * 3_600_000;

export function isValidCourseDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const m = DATE_PATTERN.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  // 2월 30일처럼 없는 날짜는 다음 달로 넘어가므로 되돌려 비교해서 거른다
  return y >= 2000 && y <= 2100 && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

function toUtc(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

const fromUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** 한국 시각 기준 오늘 "YYYY-MM-DD" */
export function todayKst(now = new Date()) {
  return fromUtc(now.getTime() + KST_OFFSET_MS);
}

export function addDays(date: string, days: number) {
  return fromUtc(toUtc(date) + days * DAY_MS);
}

/** month: 0~11, weekday: 0(일)~6(토) */
export function dayInfo(date: string) {
  const d = new Date(toUtc(date));
  return { month: d.getUTCMonth(), day: d.getUTCDate(), weekday: d.getUTCDay() };
}

export const weekdayName = (date: string) => WEEKDAYS[dayInfo(date).weekday];

/** "12월 7일" */
export function monthDay(date: string) {
  const { month, day } = dayInfo(date);
  return `${month + 1}월 ${day}일`;
}

/** "12월 7일(월)" */
export function formatCourseDate(date: string) {
  return `${monthDay(date)}(${weekdayName(date)})`;
}

/** "12/7(월)" (설정 줄처럼 좁은 곳) */
export function shortCourseDate(date: string) {
  const { month, day } = dayInfo(date);
  return `${month + 1}/${day}(${weekdayName(date)})`;
}

/** 오늘부터 n일 */
export function upcomingDates(n: number, now = new Date()) {
  const today = todayKst(now);
  return Array.from({ length: n }, (_, i) => addDays(today, i));
}

/** 그날 미리 알면 좋은 것 (붐벼서 예약이 필요하거나 쉬는 곳이 많은 날). "월-일" */
const DAY_NOTICES: Record<string, string> = {
  "12-24": "크리스마스이브 저녁엔 식당·바가 일찍 차요. 저녁 자리는 미리 예약해 두세요",
  "12-25": "크리스마스엔 어디든 붐벼요. 식당은 미리 예약해 두세요",
  "12-31": "12월 31일 저녁엔 식당·바가 일찍 차요. 미리 예약해 두세요",
  "1-1": "1월 1일엔 쉬는 박물관·가게가 많아요. 가기 전에 영업하는지 확인해 주세요",
  "2-14": "밸런타인데이 저녁엔 식당이 일찍 차요. 미리 예약해 두세요",
};

export function dayNotice(date: string): string | null {
  const { month, day } = dayInfo(date);
  return DAY_NOTICES[`${month + 1}-${day}`] ?? null;
}

/** 두 날짜 사이 날 수 (end - start) */
export function daysBetween(start: string, end: string) {
  return Math.round((toUtc(end) - toUtc(start)) / DAY_MS);
}

/** "당일" / "1박 2일" / "2박 3일" */
export function nightsLabel(nights: number) {
  return nights > 0 ? `${nights}박 ${nights + 1}일` : "당일";
}

/**
 * 설정 줄에 쓰는 짧은 기간: "12/24(목)" / "12/24(목)~26(토)" (같은 달이면 끝 날의 달은 뺀다) / "12/30(수)~1/2(토)".
 * 휴대폰 설정 줄 버튼에 다 들어가게 짧게. date가 없으면(안 고름) 오늘부터로 본다
 */
export function shortCourseRange(date: string | null, nights: number, now = new Date()) {
  const start = date ?? todayKst(now);
  if (nights <= 0) return shortCourseDate(start);
  const end = addDays(start, nights);
  const sameMonth = dayInfo(start).month === dayInfo(end).month;
  return `${shortCourseDate(start)}~${sameMonth ? `${dayInfo(end).day}(${weekdayName(end)})` : shortCourseDate(end)}`;
}

/** "12월 24일(목) ~ 12월 26일(토)" (1박 이상) / "12월 24일(목)" */
export function formatCourseRange(date: string, nights: number) {
  return nights > 0 ? `${formatCourseDate(date)} ~ ${formatCourseDate(addDays(date, nights))}` : formatCourseDate(date);
}
