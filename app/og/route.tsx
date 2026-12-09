import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";
import { guardRequest } from "@/lib/api-guard";
import { addDays, formatCourseDate, formatCourseRange, nightsLabel } from "@/lib/course/date";
import { formatMinutes, TRAVEL_LABELS } from "@/lib/course/geo";
import { placeholderName, type CategoryId } from "@/lib/course/categories";
import { buildSchedule, formatClock, type ScheduleItem, type ScheduleSlot } from "@/lib/course/schedule";
import { decodeCourse, SHARE_PARAM } from "@/lib/course/share";
import { findDateType } from "@/lib/date-test";
import { findGlampingArea } from "@/lib/glamping";
import { decodeMidpoint, findMeetingSpots, MIDPOINT_PARAM, toMidpointPeople } from "@/lib/midpoint";
import { findRegion, regionFullName } from "@/lib/region-guide";

/**
 * 링크 미리보기 이미지 (카카오톡·메신저·SNS에 링크를 붙였을 때 보이는 1200×630 그림).
 * - /og                      사이트 기본
 * - /og?c=...                공유받은 코스: 코스 이름 + 장소 순서(+시간표)
 * - /og?region=seoul.seongsu 지역 가이드 페이지
 * - /og?glamping=gapyeong   글램핑 가이드 (all = 글램핑 목록 페이지)
 * - /og?p=...                중간 지점 찾기 결과: 1위 동네 + 출발지들
 *
 * 같은 주소면 그림도 같으므로 CDN에 오래 캐시한다.
 */

const BRAND = "#3182f6";
const INK = "#191f28";
const SUB = "#4e5968";
const MUTED = "#8b95a1";
const MAX_STOPS = 5;

/**
 * 한글 폰트: 필요한 글자만 담은 부분 폰트를 Google Fonts에서 받는다 (전체 한글 폰트는 수 MB라 느림).
 * User-Agent 없이 요청하면 ImageResponse가 읽을 수 있는 TTF 주소를 돌려준다.
 */
async function loadFont(text: string, weight: 500 | 800) {
  const css = await (
    await fetch(`https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@${weight}&text=${encodeURIComponent(text)}`, {
      cache: "force-cache",
    })
  ).text();
  const url = css.match(/src: url\((.+?)\) format\('(opentype|truetype)'\)/)?.[1];
  if (!url) throw new Error("폰트를 불러오지 못했습니다");
  return (await fetch(url, { cache: "force-cache" })).arrayBuffer();
}

type Content = { badge: string; title: string; lines: string[]; footnote?: string };

function siteContent(): Content {
  return {
    badge: "데이트 · 약속 · 여행 코스 빌더",
    title: "만날 곳부터 갈 곳까지\n코스로 한 번에 정해요",
    lines: ["한 곳만 정하면 앞뒤 코스를 주변에서 골라 완성해요"],
  };
}

function courseContent(encoded: string): Content | null {
  const course = decodeCourse(encoded);
  if (!course) return null;
  const places = course.stops.flatMap((s) => (s.place ? [s.place] : []));
  if (places.length === 0) return null;
  const schedule = course.startTime ? buildSchedule(course.stops, course.startTime, course.travelPref ?? "transit", course.nights ?? 0) : null;
  const lines = places.slice(0, MAX_STOPS).map((p, i) => {
    const time = schedule?.items[i] ? `${formatClock(schedule.items[i].arrive).text}  ` : "";
    return `${time}${i + 1}. ${p.name}`;
  });
  return {
    // 날짜를 골라 보낸 코스면 "12월 24일(목) 코스"
    badge: course.date ? `${formatCourseDate(course.date)} 코스` : "공유받은 코스",
    title: course.title || `${places[0].name} 코스`,
    lines,
    footnote: places.length > MAX_STOPS ? `외 ${places.length - MAX_STOPS}곳` : undefined,
  };
}

function glampingContent(value: string): Content | null {
  if (value === "all") {
    return { badge: "1박 2일 글램핑 가이드", title: "경기·강원·충청 글램핑\n1박 2일 코스까지 한 번에", lines: ["글램핑장 · 장보기 · 볼거리 · 다음 날 브런치까지"] };
  }
  const area = findGlampingArea(value);
  if (!area) return null;
  return {
    badge: "1박 2일 글램핑 가이드",
    title: `${area.name} 글램핑 추천\n1박 2일 코스까지 한 번에`,
    lines: [`서울에서 ${area.fromSeoul} · ${area.sights.join(" · ")}`],
  };
}

function regionContent(value: string): Content | null {
  const [provinceId, hotspotId] = value.split(".");
  const ref = findRegion(provinceId, hotspotId);
  if (!ref) return null;
  return {
    badge: "지역별 코스 가이드",
    title: `${regionFullName(ref)}\n데이트 코스 · 가볼만한 곳`,
    lines: ["리뷰 많은 맛집 · 카페 · 가볼만한 곳 인기 순위"],
  };
}

function midpointContent(encoded: string): Content | null {
  const points = decodeMidpoint(encoded);
  if (!points) return null;
  const [top] = findMeetingSpots(toMidpointPeople(points));
  if (!top) return null;
  return {
    badge: "약속 장소 중간 지점",
    title: `모두에게 공평한 약속 장소\n${top.province.name} ${top.hotspot.name}`,
    lines: [`${points.map((p) => p.name).join(" · ")} 출발`],
  };
}

/* ---------- 인스타그램 스토리용 세로 이미지 (/og?c=...&format=story, 1080×1920. 여러 날 코스는 &day=2로 하루씩) ---------- */

const STORY_MAX_STOPS = 6;
const STORY_WIDTH = 1080;
const STORY_HEIGHT = 1920;
const STORY_PAD_X = 84;
/** 시각 칸 · 점 칸 너비 (장소 이름이 시작하는 위치 = 150 + 28 + 28*2) */
const TIME_COL = 150;
const DOT = 28;

/** "서울 성동구 연무장길 8" → "성동구 연무장길" */
const shortAddr = (address: string) => address.split(" ").slice(1, 3).join(" ");

/**
 * 글자 크기·칸 높이. 장소가 적으면 크게(roomy), 많아서 넘칠 것 같으면 촘촘하게(compact).
 * 그래도 넘치면 Plan B 줄을 빼고, 그래도 넘치면 장소 수를 줄여 "외 N곳"으로.
 * 그림은 이 높이 그대로 그리므로(아래 storyHeight) 칸 높이를 바꾸면 둘 다 같이 바뀐다
 */
const STORY_SIZES = {
  roomy: { padTop: 140, padBottom: 110, title: 84, name: 54, sub: 32, time: 44, leave: 28, pill: 30, nameH: 72, lineH: 48, moveH: 100, dayH: 80, statsH: 190 },
  normal: { padTop: 120, padBottom: 96, title: 76, name: 48, sub: 30, time: 40, leave: 26, pill: 28, nameH: 62, lineH: 42, moveH: 82, dayH: 70, statsH: 168 },
  compact: { padTop: 96, padBottom: 76, title: 64, name: 42, sub: 27, time: 36, leave: 24, pill: 26, nameH: 54, lineH: 38, moveH: 68, dayH: 58, statsH: 148 },
};
type StorySize = (typeof STORY_SIZES)["normal"];

/** 스토리 한 줄의 재료: 장소(시간표 줄) 또는 아직 정하지 않은 칸 */
type StoryEntry = { item: ScheduleItem; day: number } | { item?: undefined; slot: ScheduleSlot; categoryId: CategoryId | null; day: number };

type StoryItem = {
  time: string;
  /** 떠나는 시각 ("~13:30"). 시작 시각을 정했을 때만 */
  leave: string | null;
  /** 장소 이름 줄 (한 줄, 길면 낱말 단위로 두 줄) */
  name: string[];
  sub: string;
  planB: string | null;
  /** 숙소: "입실 15:00 · 다음 날 11:00 퇴실" */
  stay: string | null;
  /** 다음 장소까지 ("자차 37분"). 그림의 마지막 장소면 null */
  move: string | null;
  /** 1박 2일이면 그날의 첫 장소 위에 "1일차 · 12월 24일(목)" */
  day: string | null;
};

/** 글자 폭 어림: 한글·그림 글자는 글자 크기만큼, 영문·숫자는 절반 남짓, 띄어쓰기는 1/4쯤 */
function textWidth(text: string, size: number) {
  let width = 0;
  for (const ch of text) width += /[ㄱ-ㅎ가-힣]/.test(ch) || ch.codePointAt(0)! > 0x2000 ? size : ch === " " ? size * 0.28 : size * 0.58;
  return width;
}

const TITLE_LINE = STORY_WIDTH - STORY_PAD_X * 2;
/** 장소 이름·설명 줄이 쓸 수 있는 폭 (시각 칸·점 칸을 뺀 나머지) */
const NAME_LINE = STORY_WIDTH - STORY_PAD_X * 2 - TIME_COL - DOT * 3;
/** 장소 이름 둘째 줄이 더하는 높이 */
const nameLine2H = (S: StorySize) => Math.round(S.name * 1.22);

/** 한 줄 폭 안에 들어가게 뒤를 "…"로 자른다 (글자 수가 아니라 폭으로: 한글은 넓고 영문·숫자는 좁다) */
function fitLine(text: string, size: number, width = NAME_LINE) {
  if (textWidth(text, size) <= width) return text;
  const chars = Array.from(text);
  while (chars.length > 1 && textWidth(`${chars.join("")}…`, size) > width) chars.pop();
  return `${chars.join("").trimEnd()}…`;
}

/**
 * 장소 이름 줄 나누기: 한 줄에 들어가면 그대로, 아니면 낱말 단위로 두 줄까지 (둘째 줄이 넘치면 "…").
 * 띄어쓰기 없이 한 줄보다 긴 이름("해운대달맞이빵청계천점")은 한 줄에서 자른다.
 * 줄을 직접 나눠 그려서, 그림 엔진이 알아서 줄을 바꾸다 아래 줄과 겹치던 문제가 없다
 */
function fitName(name: string, size: number): string[] {
  if (textWidth(name, size) <= NAME_LINE) return [name];
  const words = name.split(/\s+/).filter(Boolean);
  if (words.length < 2 || textWidth(words[0], size) > NAME_LINE) return [fitLine(name, size)];
  let first = words[0];
  let i = 1;
  while (i < words.length && textWidth(`${first} ${words[i]}`, size) <= NAME_LINE) first = `${first} ${words[i++]}`;
  return [first, fitLine(words.slice(i).join(" "), size)];
}

/**
 * 제목을 두 줄 안에: 낱말 단위로 줄을 넘기므로(줄 끝이 조금 빈다) 1.6줄 분량까지는 그대로, 넘으면 1.5줄 분량에서 자른다.
 * (글자 수로 자르면 첫 줄이 꽉 찬 제목에서 "…"만 둘째 줄로 넘어갔다)
 */
function fitTitle(title: string, S: StorySize) {
  if (textWidth(title, S.title) <= TITLE_LINE * 1.6) return title;
  const chars = Array.from(title);
  while (chars.length > 1 && textWidth(`${chars.join("")}…`, S.title) > TITLE_LINE * 1.5) chars.pop();
  return `${chars.join("").trimEnd()}…`;
}

const titleLines = (title: string, S: StorySize) => (textWidth(title, S.title) > TITLE_LINE ? 2 : 1);

/** 이 크기로 그렸을 때의 높이 (아래 그림의 여백·칸 높이와 같은 값) */
function storyHeight(S: StorySize, title: string, items: StoryItem[], hasMore: boolean) {
  const head = S.padTop + 64 + 56 + titleLines(title, S) * S.title * 1.2 + 28 + (S.pill + 22) + 52;
  const body = items.reduce(
    (h, it) =>
      h +
      (it.day ? S.dayH : 0) +
      S.nameH +
      (it.name.length - 1) * nameLine2H(S) +
      S.lineH +
      (it.planB ? S.lineH : 0) +
      (it.stay ? S.lineH : 0) +
      (it.move ? S.moveH : 0),
    0,
  );
  const foot = (hasMore ? 50 : 0) + 40 + S.statsH + 28 + 36 + S.padBottom;
  return head + body + foot;
}

/** onlyDay: 여러 날 코스에서 그날 일정만 한 장에 (한 장에 며칠을 다 담으면 넘쳐서 하루씩 저장한다) */
async function storyImage(encoded: string, onlyDay: number | null = null) {
  const course = decodeCourse(encoded);
  const stops = course?.stops.filter((s) => s.place) ?? [];
  if (!course || stops.length === 0) return new Response("코스가 없어요", { status: 400 });

  const startTime = course.startTime ?? "12:00";
  const schedule = buildSchedule(course.stops, startTime, course.travelPref ?? "transit", course.nights ?? 0);
  const { date } = course;
  const dayText = (day: number) => (date ? `${day}일차 · ${formatCourseDate(addDays(date, day - 1))}` : `${day}일차`);

  // 코스 순서대로 줄: 장소 + 아직 정하지 않은 칸("☕ 카페") (빈 숙소 칸은 하룻밤으로만 센다)
  const itemByKey = new Map(schedule.items.map((it) => [it.stop.key, it]));
  const slotByKey = new Map(schedule.slots.map((s) => [s.key, s]));
  const entries = course.stops
    .flatMap((s): StoryEntry[] => {
      const item = itemByKey.get(s.key);
      if (item) return [{ item, day: item.day }];
      const slot = slotByKey.get(s.key);
      return slot ? [{ slot, categoryId: s.categoryId, day: slot.day }] : [];
    })
    .filter((e) => onlyDay === null || e.day === onlyDay);
  const dayPlaces = entries.flatMap((e) => (e.item ? [e.item.stop.place] : []));
  if (entries.length === 0 || dayPlaces.length === 0) return new Response("그날 일정이 없어요", { status: 400 });

  // 그림에 넣을 줄 count개 (마지막 줄엔 이동 칸이 없다. 이동 시간은 두 장소가 이어질 때만)
  const buildItems = (count: number, withPlanB: boolean, S: StorySize): StoryItem[] =>
    entries.slice(0, count).map((entry, i, shown) => {
      // 하루만 그릴 때는 날짜 띠 대신 위쪽 배지에 그날을 적는다
      const day = onlyDay === null && schedule.overnight && (i === 0 || shown[i - 1].day !== entry.day) ? dayText(entry.day) : null;
      if (!entry.item) {
        const { emoji, name } = placeholderName(entry.categoryId);
        return {
          time: course.startTime ? formatClock(entry.slot.arrive).text : `${i + 1}`,
          leave: course.startTime ? formatClock(entry.slot.leave).text : null,
          name: [`${emoji} ${name}`],
          sub: "어디 갈지 아직 안 정했어요",
          planB: null,
          stay: null,
          move: null,
          day,
        };
      }
      const it = entry.item;
      const nextIsPlace = i < count - 1 && Boolean(shown[i + 1].item);
      return {
        time: course.startTime ? formatClock(it.arrive).text : `${i + 1}`,
        // 숙소는 자고 나오니 떠나는 시각이 없다 (입실하고 다시 나가면 나가는 시각)
        leave: course.startTime && (!it.overnight || it.midDay) ? formatClock(it.leave).text : null,
        name: fitName(it.stop.place.name, S.name),
        sub: fitLine(`${it.stop.place.category.split(" > ").slice(-1)[0]} · ${shortAddr(it.stop.place.address)}`, S.sub),
        // "Plan B · " 글자만큼 뺀 폭에 맞춘다
        planB: withPlanB && it.stop.alternates?.[0] ? fitLine(it.stop.alternates[0].name, S.sub, NAME_LINE - textWidth("Plan B · ", S.sub)) : null,
        stay: it.overnight ? `입실 ${it.overnight.checkIn} · 다음 날 ${it.overnight.checkOut} 퇴실` : null,
        move: it.next && nextIsPlace ? `${TRAVEL_LABELS[it.next.mode].label} ${formatMinutes(it.next.minutes)}` : null,
        day,
      };
    });

  const fullTitle = course.title || `${stops[0].place!.name} 코스`;
  // 크게 → 보통 → 촘촘하게 → Plan B 줄 빼기 → 장소 줄이기 순으로, 처음 들어맞는 것
  let count = Math.min(entries.length, STORY_MAX_STOPS);
  let withPlanB = true;
  const fits = (size: StorySize) =>
    storyHeight(size, fitTitle(fullTitle, size), buildItems(count, withPlanB, size), count < entries.length) <= STORY_HEIGHT;
  const S: StorySize = [STORY_SIZES.roomy, STORY_SIZES.normal].find(fits) ?? STORY_SIZES.compact;
  if (!fits(S)) withPlanB = false;
  while (!fits(S) && count > 3) count -= 1;
  const title = fitTitle(fullTitle, S);
  const items = buildItems(count, withPlanB, S);
  const more = entries.length - count;

  // 제목 아래 작은 칸: (하루만이면 "2박 3일 중 2일차") · 동네 · 이동 수단 (모든 구간을 걸어가면 "도보 코스")
  const area = dayPlaces[0].address.split(" ")[1];
  // 하루만이면 그날 안에서 이어지는 구간만 (전날 숙소에서 오는 길·그날 밤 숙소에서 다음 날로 가는 길은 뺀다)
  const legs =
    onlyDay === null
      ? schedule.items.flatMap((it) => (it.next ? [it.next] : []))
      : entries.flatMap((e, i) => (e.item?.next && entries[i + 1]?.item ? [e.item.next] : []));
  const travel = legs.length > 0 && legs.every((l) => l.mode === "walk") ? "🚶 도보 코스" : course.travelPref === "car" ? "🚗 자차" : "🚇 대중교통";
  const nights = Math.max(schedule.nights, course.nights ?? 0);
  const chips = [onlyDay !== null ? `🗓️ ${nightsLabel(nights)} 중 ${onlyDay}일차` : null, area ? `📍 ${area}` : null, travel].filter((c): c is string => Boolean(c));
  const badge =
    onlyDay !== null
      ? date
        ? formatCourseDate(addDays(date, onlyDay - 1))
        : `${onlyDay}일차`
      : date
        ? formatCourseRange(date, nights)
        : nights > 0
          ? `${nightsLabel(nights)} 코스`
          : "데이트 코스";

  // 맨 아래 한눈에 보기 (예전 "이 코스 열기" 버튼 자리. 사진이라 누를 수 없어서 정보로 바꿨다)
  const moveMinutes = legs.reduce((sum, l) => sum + l.minutes, 0);
  // 하루만이면 그날 첫 장소 도착 ~ 마지막 장소 떠나는 시각(숙소면 입실 시각)
  const dayItems = entries.flatMap((e) => (e.item ? [e.item] : []));
  const lastItem = dayItems[dayItems.length - 1];
  const stats = [
    { label: "장소", value: `${dayPlaces.length}곳` },
    { label: "이동", value: moveMinutes > 0 ? formatMinutes(moveMinutes) : "-" },
    {
      label: "일정",
      value: onlyDay !== null
        ? course.startTime
          ? `${formatClock(dayItems[0].arrive).text}~${formatClock(lastItem.overnight && !lastItem.midDay ? lastItem.arrive : lastItem.leave).text}`
          : `${onlyDay}일차`
        : nights > 0
        ? nightsLabel(nights)
        : course.startTime
          ? `${formatClock(schedule.start).text}~${formatClock(schedule.end).text}`
          : `약 ${formatMinutes(schedule.end - schedule.start)}`,
    },
  ];
  const footer = "bcourse.co.kr";

  const allText = [
    "B - Course 외 곳 ~ Plan B · 0123456789",
    badge,
    title,
    footer,
    ...chips,
    ...stats.flatMap((s) => [s.label, s.value]),
    ...items.flatMap((it) => [it.time, it.leave, it.name.join(""), it.sub, it.planB, it.stay, it.move, it.day]),
  ]
    .filter(Boolean)
    .join("");
  const [regular, bold] = await Promise.all([loadFont(allText, 500), loadFont(allText, 800)]);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          padding: `${S.padTop}px ${STORY_PAD_X}px ${S.padBottom}px`,
          background: "linear-gradient(180deg, #ffffff 0%, #eef5ff 100%)",
          fontFamily: "Noto Sans KR",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18, height: 64 }}>
          <div style={{ width: 64, height: 64, borderRadius: 18, background: BRAND, display: "flex", alignItems: "center", justifyContent: "center", color: "white", fontSize: 36, fontWeight: 800 }}>B</div>
          <div style={{ fontSize: 40, fontWeight: 800, color: INK }}>B - Course</div>
          <div style={{ marginLeft: 8, padding: "8px 22px", borderRadius: 999, background: "#e8f3ff", color: BRAND, fontSize: 28, fontWeight: 800 }}>{badge}</div>
        </div>

        <div style={{ display: "flex", marginTop: 56, fontSize: S.title, fontWeight: 800, color: INK, lineHeight: 1.2, letterSpacing: -2, wordBreak: "keep-all" }}>{title}</div>

        <div style={{ display: "flex", gap: 12, marginTop: 28 }}>
          {chips.map((c) => (
            <div key={c} style={{ display: "flex", alignItems: "center", height: S.pill + 22, padding: "0 20px", borderRadius: 999, background: "white", color: SUB, fontSize: S.pill, fontWeight: 500 }}>
              {c}
            </div>
          ))}
        </div>

        {/* 장소가 적어 자리가 남으면 시간표를 가운데로 (위아래 빈칸을 나눠 갖는다) */}
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", flex: 1, marginTop: 52 }}>
          {items.map((it, i) => (
            <div key={i} style={{ display: "flex", flexDirection: "column" }}>
              {it.day && (
                <div style={{ display: "flex", alignItems: "center", height: S.dayH }}>
                  <div style={{ display: "flex", padding: "6px 22px", borderRadius: 999, background: INK, color: "white", fontSize: S.pill, fontWeight: 800 }}>{it.day}</div>
                </div>
              )}
              <div style={{ display: "flex" }}>
                <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", width: TIME_COL }}>
                  <div style={{ display: "flex", alignItems: "center", height: S.nameH, fontSize: S.time, fontWeight: 800, color: INK }}>{it.time}</div>
                  {it.leave && <div style={{ display: "flex", fontSize: S.leave, fontWeight: 500, color: MUTED }}>~{it.leave}</div>}
                </div>
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: DOT, margin: `0 ${DOT}px` }}>
                  <div style={{ width: DOT, height: DOT, marginTop: (S.nameH - DOT) / 2, borderRadius: 999, background: BRAND }} />
                  {it.move && <div style={{ width: 4, flex: 1, background: "#c9d6ea" }} />}
                </div>
                <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
                  {/* 이름 줄은 미리 나눈 대로 한 줄씩 (그림 엔진이 줄을 다시 바꾸지 않게 nowrap) */}
                  <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", height: S.nameH + (it.name.length - 1) * nameLine2H(S) }}>
                    {it.name.map((line, j) => (
                      <div key={j} style={{ display: "flex", fontSize: S.name, fontWeight: 800, color: INK, lineHeight: 1.2, whiteSpace: "nowrap" }}>
                        {line}
                      </div>
                    ))}
                  </div>
                  <div style={{ display: "flex", alignItems: "center", height: S.lineH, fontSize: S.sub, fontWeight: 500, color: MUTED, whiteSpace: "nowrap" }}>{it.sub}</div>
                  {it.stay && <div style={{ display: "flex", alignItems: "center", height: S.lineH, fontSize: S.sub, fontWeight: 800, color: BRAND }}>{it.stay}</div>}
                  {it.planB && <div style={{ display: "flex", alignItems: "center", height: S.lineH, fontSize: S.sub, fontWeight: 500, color: SUB, whiteSpace: "nowrap" }}>Plan B · {it.planB}</div>}
                  {it.move && (
                    <div style={{ display: "flex", alignItems: "center", height: S.moveH }}>
                      <div style={{ display: "flex", padding: "6px 20px", borderRadius: 999, background: "#ffffff", color: SUB, fontSize: S.pill, fontWeight: 500 }}>{it.move}</div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
          {more > 0 && (
            <div style={{ display: "flex", alignItems: "center", height: 50, marginLeft: TIME_COL + DOT * 3, fontSize: S.sub, color: MUTED }}>외 {more}곳</div>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", marginTop: 40, height: S.statsH, borderRadius: 32, background: "white" }}>
          {stats.map((s, i) => (
            <div
              key={s.label}
              style={{ display: "flex", flexDirection: "column", alignItems: "center", flex: 1, ...(i > 0 ? { borderLeft: "2px solid #e5ebf3" } : {}) }}
            >
              <div style={{ display: "flex", fontSize: S.sub, fontWeight: 500, color: MUTED }}>{s.label}</div>
              <div style={{ display: "flex", marginTop: 8, fontSize: S.time, fontWeight: 800, color: INK }}>{s.value}</div>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", justifyContent: "center", alignItems: "center", height: 36, marginTop: 28, fontSize: 28, fontWeight: 500, color: MUTED }}>{footer}</div>
      </div>
    ),
    {
      width: STORY_WIDTH,
      height: STORY_HEIGHT,
      fonts: [
        { name: "Noto Sans KR", data: regular, weight: 500, style: "normal" },
        { name: "Noto Sans KR", data: bold, weight: 800, style: "normal" },
      ],
      headers: { "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800" },
    },
  );
}

/* ---------- 데이트 유형 테스트 결과 카드 (/og?test=dessert, 스토리용은 &format=story) ---------- */

function testContent(id: string): Content | null {
  if (id === "intro") {
    return { badge: "💘 데이트 유형 테스트", title: "나의 데이트 유형은?\n1분 테스트", lines: ["결과에 딱 맞는 데이트 코스까지 짜 드려요"] };
  }
  const type = findDateType(id);
  if (!type) return null;
  return { badge: "💘 데이트 유형 테스트", title: `나의 데이트 유형은
${type.emoji} ${type.name}`, lines: [type.tagline, type.traits.join("  ")] };
}

async function storyTestImage(id: string) {
  const type = findDateType(id);
  if (!type) return new Response("유형이 없어요", { status: 400 });
  const match = findDateType(type.match);
  const allText = `B - Course bcourse.co.kr/test 나도 테스트하기 나의 데이트 유형은 찰떡궁합 데이트 유형 테스트 ${type.name}${type.tagline}${type.description}${type.traits.join("")}${match?.name ?? ""}`;
  const [regular, bold] = await Promise.all([loadFont(allText, 500), loadFont(allText, 800)]);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", padding: "130px 90px 120px", background: "linear-gradient(180deg, #fff5f7 0%, #eef5ff 100%)", fontFamily: "Noto Sans KR" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div style={{ width: 56, height: 56, borderRadius: 16, background: BRAND, display: "flex", alignItems: "center", justifyContent: "center", color: "white", fontSize: 32, fontWeight: 800 }}>B</div>
          <div style={{ fontSize: 36, fontWeight: 800, color: INK }}>B - Course</div>
        </div>
        <div style={{ display: "flex", marginTop: 110, fontSize: 40, fontWeight: 500, color: SUB }}>나의 데이트 유형은</div>
        <div style={{ display: "flex", marginTop: 40, fontSize: 220 }}>{type.emoji}</div>
        <div style={{ display: "flex", marginTop: 30, fontSize: 92, fontWeight: 800, color: INK, letterSpacing: -2 }}>{type.name}</div>
        <div style={{ display: "flex", marginTop: 24, fontSize: 42, fontWeight: 500, color: BRAND }}>{type.tagline}</div>
        <div style={{ display: "flex", marginTop: 56, fontSize: 36, fontWeight: 500, color: SUB, textAlign: "center", lineHeight: 1.55, maxWidth: 860 }}>{type.description}</div>
        <div style={{ display: "flex", gap: 16, marginTop: 52 }}>
          {type.traits.map((t) => (
            <div key={t} style={{ display: "flex", padding: "12px 28px", borderRadius: 999, background: "white", color: INK, fontSize: 34, fontWeight: 800 }}>{t}</div>
          ))}
        </div>
        {match && (
          <div style={{ display: "flex", marginTop: 64, fontSize: 36, fontWeight: 500, color: SUB }}>
            찰떡궁합 · {match.emoji} {match.name}
          </div>
        )}
        {/* 사진이라 누를 수 없으므로 버튼 모양 대신 안내 글로 (어디서 하는지만 알려 준다) */}
        <div style={{ display: "flex", marginTop: "auto", fontSize: 36, fontWeight: 800, color: BRAND }}>bcourse.co.kr/test 에서 나도 테스트하기</div>
      </div>
    ),
    {
      width: 1080,
      height: 1920,
      fonts: [
        { name: "Noto Sans KR", data: regular, weight: 500, style: "normal" },
        { name: "Noto Sans KR", data: bold, weight: 800, style: "normal" },
      ],
      headers: { "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800" },
    },
  );
}

export async function GET(req: NextRequest) {
  const blocked = guardRequest(req, "og");
  if (blocked) return blocked;

  const { searchParams } = req.nextUrl;
  const encoded = searchParams.get(SHARE_PARAM);
  const test = searchParams.get("test");
  if (test && searchParams.get("format") === "story") {
    try {
      return await storyTestImage(test);
    } catch (err) {
      console.warn("[og] 테스트 이미지 생성 실패:", err instanceof Error ? err.message : err);
      return new Response("이미지를 만들지 못했어요", { status: 500 });
    }
  }
  if (encoded && searchParams.get("format") === "story") {
    // 여러 날 코스의 하루 (1~6일차). 잘못된 값이면 전체
    const day = Number(searchParams.get("day"));
    try {
      return await storyImage(encoded, Number.isInteger(day) && day >= 1 && day <= 6 ? day : null);
    } catch (err) {
      console.warn("[og] 스토리 이미지 생성 실패:", err instanceof Error ? err.message : err);
      return new Response("이미지를 만들지 못했어요", { status: 500 });
    }
  }
  const region = searchParams.get("region");
  const glamping = searchParams.get("glamping");
  const midpoint = searchParams.get(MIDPOINT_PARAM);
  const season = searchParams.get("season");
  const content =
    (encoded && courseContent(encoded)) ||
    (test && testContent(test)) ||
    (season === "christmas" && {
      badge: "🎄 크리스마스 · 연말 데이트",
      title: "크리스마스 데이트 코스\n트리·일루미네이션 명소",
      lines: ["명동 · 종로 · 잠실 · 여의도 · 성수 · 강남 · 해운대 · 서면"],
    }) ||
    (season === "yearend" && {
      badge: "🎆 연말 · 새해 데이트",
      title: "연말 데이트 코스\n해넘이·카운트다운·해돋이 명소",
      lines: ["보신각 · 롯데월드타워 · N서울타워 · 한강 · 해운대 · 광안리 · 정동진"],
    }) ||
    (midpoint && midpointContent(midpoint)) ||
    (region && regionContent(region)) ||
    (glamping && glampingContent(glamping)) ||
    siteContent();

  const allText = `B - Course bcourse.co.kr ${content.badge}${content.title}${content.lines.join("")}${content.footnote ?? ""}`;
  try {
    const [regular, bold] = await Promise.all([loadFont(allText, 500), loadFont(allText, 800)]);
    const isList = Boolean(encoded) && content.lines.length > 1;

    return new ImageResponse(
      (
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: "64px 72px",
            background: "linear-gradient(135deg, #ffffff 0%, #eef5ff 100%)",
            fontFamily: "Noto Sans KR",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div
              style={{
                width: 52,
                height: 52,
                borderRadius: 14,
                background: BRAND,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "white",
                fontSize: 30,
                fontWeight: 800,
              }}
            >
              B
            </div>
            <div style={{ fontSize: 34, fontWeight: 800, color: INK }}>B - Course</div>
            <div
              style={{
                marginLeft: 12,
                padding: "6px 18px",
                borderRadius: 999,
                background: "#e8f3ff",
                color: BRAND,
                fontSize: 24,
                fontWeight: 800,
              }}
            >
              {content.badge}
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: isList ? 22 : 28 }}>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                fontSize: isList ? 58 : 68,
                fontWeight: 800,
                color: INK,
                lineHeight: 1.25,
                letterSpacing: -1.5,
              }}
            >
              {content.title.split("\n").map((line) => (
                <span key={line}>{line.length > 22 ? `${line.slice(0, 21)}…` : line}</span>
              ))}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {content.lines.map((line) => (
                <span key={line} style={{ fontSize: isList ? 32 : 30, fontWeight: 500, color: isList ? INK : SUB }}>
                  {line.length > 34 ? `${line.slice(0, 33)}…` : line}
                </span>
              ))}
              {content.footnote && <span style={{ fontSize: 26, color: MUTED }}>{content.footnote}</span>}
            </div>
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end", fontSize: 24, color: MUTED, fontWeight: 500 }}>bcourse.co.kr</div>
        </div>
      ),
      {
        width: 1200,
        height: 630,
        fonts: [
          { name: "Noto Sans KR", data: regular, weight: 500, style: "normal" },
          { name: "Noto Sans KR", data: bold, weight: 800, style: "normal" },
        ],
        headers: { "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800" },
      },
    );
  } catch (err) {
    console.warn("[og] 미리보기 이미지 생성 실패:", err instanceof Error ? err.message : err);
    return new Response("미리보기 이미지를 만들지 못했어요", { status: 500 });
  }
}
