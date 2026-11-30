import { inferCategoryId, type CategoryId } from "./categories";
import { addDays, dayInfo, isValidCourseDate, monthDay, todayKst } from "./date";
import { buildSchedule, MAX_STAY, STAY_STEP } from "./schedule";
import type { CourseStop, Place, TravelPref } from "./types";

/**
 * 도착 시각에 문을 닫았을 수 있는 곳 (업종별 보통 영업시간으로 짐작).
 *
 * 교수님 피드백(11/30): 즉흥 데이트에선 찾아간 곳이 영업 전·브레이크타임인 일이 많은데, 지금은 장소마다 네이버 지도로 나가서 확인해야 한다.
 * 시간표에 도착 시각이 있으니 그 시각에 영업하지 않을 곳을 코스 안에서 미리 표시하고 Plan B를 바로 제안한다.
 *
 * 네이버 검색 API는 영업시간을 주지 않아서 업종으로 짐작한다 (정확한 시각이 아니다).
 * 그래서 화면에 "보통 ~해요"로 적고 네이버 지도 확인 링크를 같이 둔다.
 * 요일·해 지는 시각은 코스 날짜(설정 줄에서 고름, lib/course/date.ts) 기준이고, 날짜를 안 골랐으면 오늘 기준으로 본다
 */
export type HoursWarning = {
  /** 화면에 보일 이유 ("15~17시는 브레이크타임인 식당이 많아요") */
  reason: string;
  /** 보통 이 시각(자정부터 분)에 연다 → 앞 장소에서 그만큼 더 머물면 해결된다 */
  opensAt?: number;
  /** 대신 갈 만한 업종 (닫는 시간이 지났을 때) */
  suggest?: CategoryId;
};

const at = (h: number, m = 0) => h * 60 + m;

/** 서울 해 지는 시각 (월별 대략). 야경은 해가 진 뒤에 가야 보인다 */
const SUNSET = [at(17, 40), at(18, 10), at(18, 40), at(19, 5), at(19, 30), at(19, 55), at(19, 55), at(19, 30), at(18, 55), at(18, 10), at(17, 30), at(17, 20)];

const MUSEUM = /전시|미술관|박물관|갤러리|기념관|과학관|역사관|문학관/;
const PALACE = /궁궐|고궁/;
/** 공연·영화·팝업은 늦게까지 해서 전시 규칙에서 뺀다 */
const LATE_CULTURE = /공연|영화|팝업|극장/;
/** 밤늦게까지 하는 놀거리 (공방·체험 마감 규칙에서 뺀다) */
const LATE_ACTIVITY = /방탈출|보드게임|볼링|노래|당구|오락|게임|클라이밍|VR/;
/** 월요일에도 여는 국립 박물관·미술관 (1월 1일·설·추석 당일만 쉰다) */
const MONDAY_OPEN = /국립중앙박물관|국립현대미술관|국립민속박물관|국립한글박물관/;
/** 서울 궁궐·종묘의 정기 휴일 (이름으로 찾는다. 종묘는 업종이 "문화유적"이라 궁궐 규칙에 안 걸린다) */
const PALACE_CLOSED: { pattern: RegExp; weekday: number; name: string }[] = [
  { pattern: /경복궁|종묘/, weekday: 2, name: "화요일" },
  { pattern: /창덕궁|창경궁|덕수궁|경희궁/, weekday: 1, name: "월요일" },
];
/** 브레이크타임이 거의 없는 식당 */
const NO_BREAK = /분식|패스트푸드|햄버거|국밥|해장|24시|김밥|떡볶이|브런치|샌드위치|베이글|토스트|죽/;
/** 아침·오전부터 여는 식당 */
const EARLY_FOOD = /브런치|베이커리|샌드위치|토스트|베이글|국밥|해장|죽|김밥/;

function clockText(minutes: number) {
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
}

/** 마지막 글자에 받침이 있는지 ("경복궁"이 / "종묘"가) */
function hasBatchim(word: string) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return code >= 0 && code <= 11171 && code % 28 !== 0;
}

/**
 * 도착하는 날: 코스 날짜(없으면 오늘)에 자정을 넘긴 날 수를 더한다.
 * label: 경고 문장의 주어 ("12월 7일은", 날짜를 안 골랐으면 "오늘은"·"내일은")
 */
function arrivalDay(arrive: number, date: string | null | undefined, now: Date) {
  const offset = Math.max(0, Math.floor(arrive / 1440));
  const chosen = isValidCourseDate(date);
  const day = addDays(chosen ? date : todayKst(now), offset);
  const label = chosen ? monthDay(day) : offset === 0 ? "오늘" : "내일";
  return { ...dayInfo(day), label, chosen };
}

/**
 * arrive·stay: 분 (arrive는 자정부터, 둘째 날이면 1440 이상).
 * date: 코스 날짜 "YYYY-MM-DD" (없으면 오늘 기준)
 */
export function hoursWarning(
  stop: { place: Place; categoryId?: CategoryId | null },
  arrive: number,
  stay: number,
  date?: string | null,
  now = new Date(),
): HoursWarning | null {
  const t = ((arrive % 1440) + 1440) % 1440;
  const text = stop.place.category;
  const kind = inferCategoryId(text) ?? stop.categoryId ?? null;
  const day = arrivalDay(arrive, date, now);
  const { month, weekday } = day;
  const small = t >= at(5); // 새벽 0~5시는 "밤늦게"로 본다
  // 날짜를 안 골랐을 때 요일 경고엔 "다른 날 가면 날짜를 골라 달라"는 말을 붙인다
  const pickHint = day.chosen ? "" : ". 다른 날 가면 위에서 날짜를 골라 주세요";

  // 고깃집 "경복궁"처럼 이름만 같은 식당·카페는 뺀다
  const eatery = kind === "food" || kind === "cafe" || kind === "bar";
  const palace = eatery ? undefined : PALACE_CLOSED.find((p) => p.pattern.test(stop.place.name) && p.weekday === weekday);
  if (palace) {
    const name = stop.place.name.match(palace.pattern)![0];
    return { reason: `${day.label}은 ${palace.name}이라 ${name}${hasBatchim(name) ? "이" : "가"} 쉬어요${pickHint}`, suggest: "tour" };
  }

  if (MUSEUM.test(text) || (kind === "culture" && !LATE_CULTURE.test(text))) {
    if (t >= at(17) || !small) return { reason: "전시·박물관은 보통 18시에 닫고, 입장은 17시쯤 끝나요", suggest: "night" };
    if (t < at(10)) return { reason: "전시·박물관은 보통 10시에 열어요", opensAt: at(10) };
    if (month === 0 && day.day === 1) return { reason: "1월 1일엔 쉬는 전시·박물관이 많아요", suggest: "tour" };
    if (weekday === 1 && !MONDAY_OPEN.test(stop.place.name)) {
      return { reason: `${day.label}은 월요일이라 쉬는 전시·박물관이 많아요${pickHint}`, suggest: "tour" };
    }
    return null;
  }
  if (PALACE.test(text)) {
    if (t >= at(17) || !small) return { reason: "궁궐은 보통 17~18시에 입장이 끝나요", suggest: "night" };
    if (t < at(9)) return { reason: "궁궐은 보통 9시에 열어요", opensAt: at(9) };
    return null;
  }
  if (kind === "bar") {
    if (small && t < at(17)) return { reason: "술집·바는 보통 저녁 17~18시부터 열어요", opensAt: at(17), suggest: "cafe" };
    return null;
  }
  if (kind === "cafe") {
    if (t >= at(22) || !small) return { reason: "밤 10시가 넘으면 닫는 카페가 많아요", suggest: "bar" };
    if (t < at(10)) return { reason: "아침 10시 전엔 아직 안 연 카페가 많아요", opensAt: at(10) };
    return null;
  }
  if (kind === "food") {
    if (t >= at(21) || !small) return { reason: "밤 9시가 넘으면 주문을 마감하는 식당이 많아요", suggest: "bar" };
    if (t < at(11) && !EARLY_FOOD.test(text)) return { reason: "식당은 보통 11시쯤 열어요", opensAt: at(11), suggest: "cafe" };
    if (t >= at(15) && t < at(17) && !NO_BREAK.test(text)) {
      return { reason: "15~17시는 브레이크타임인 식당이 많아요", opensAt: at(17), suggest: "cafe" };
    }
    return null;
  }
  if (kind === "activity" && !LATE_ACTIVITY.test(text)) {
    if (t >= at(20) || !small) return { reason: "공방·체험은 보통 20시 전에 끝나요", suggest: "night" };
    if (t < at(10)) return { reason: "공방·체험은 보통 10~11시에 열어요", opensAt: at(11) };
    return null;
  }
  if (kind === "night") {
    const sunset = SUNSET[month];
    if (small && t + stay <= sunset) {
      return { reason: `해 지기 전(${day.chosen ? "그날은" : "요즘은"} ${clockText(sunset)}쯤)이라 야경이 잘 안 보여요`, opensAt: sunset };
    }
  }
  return null;
}

/** 자동으로 맞출 때 앞 장소에서 더 머무는 시간의 상한 (이보다 오래 기다려야 하면 그대로 두고 화면 경고로 알린다) */
const MAX_ALIGN_MINUTES = 90;

/**
 * 자동으로 짠 코스(자동 짜기·데이트 유형 테스트·빈 칸 채우기·예시 코스)를 영업시간에 맞춘다:
 * 문 열기 전·브레이크타임에 도착하는 곳이 있으면 바로 앞 장소에서 더 머물러 여는 시각에 도착하게 한다.
 * (기본 머무는 시간대로면 12시 점심 → 카페 → 구경 → 저녁이 16시쯤이라 늘 브레이크타임에 걸렸다)
 */
export function alignToOpenHours(stops: CourseStop[], startTime: string, pref: TravelPref, date?: string | null, now = new Date()): CourseStop[] {
  let out = stops;
  for (let pass = 0; pass < stops.length; pass++) {
    const { items } = buildSchedule(out, startTime, pref);
    const fix = items.findIndex((item, i) => {
      if (i === 0 || item.overnight || items[i - 1].overnight) return false;
      const opensAt = hoursWarning(item.stop, item.arrive, item.stay, date, now)?.opensAt;
      const gap = opensAt === undefined ? 0 : opensAt - (item.arrive % 1440);
      return gap > 0 && gap <= MAX_ALIGN_MINUTES && items[i - 1].stay + gap <= MAX_STAY;
    });
    if (fix < 0) break;
    const item = items[fix];
    const prev = items[fix - 1];
    const gap = hoursWarning(item.stop, item.arrive, item.stay, date, now)!.opensAt! - (item.arrive % 1440);
    const stayMinutes = prev.stay + Math.ceil(gap / STAY_STEP) * STAY_STEP;
    out = out.map((s) => (s.key === prev.stop.key ? { ...s, stayMinutes } : s));
  }
  return out;
}
