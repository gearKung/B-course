import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";
import { guardRequest } from "@/lib/api-guard";
import { buildSchedule, formatClock } from "@/lib/course/schedule";
import { decodeCourse, SHARE_PARAM } from "@/lib/course/share";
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
  const schedule = course.startTime ? buildSchedule(course.stops, course.startTime, course.travelPref ?? "transit") : null;
  const lines = places.slice(0, MAX_STOPS).map((p, i) => {
    const time = schedule?.items[i] ? `${formatClock(schedule.items[i].arrive).text}  ` : "";
    return `${time}${i + 1}. ${p.name}`;
  });
  return {
    badge: "공유받은 코스",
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

export async function GET(req: NextRequest) {
  const blocked = guardRequest(req, "og");
  if (blocked) return blocked;

  const { searchParams } = req.nextUrl;
  const encoded = searchParams.get(SHARE_PARAM);
  const region = searchParams.get("region");
  const glamping = searchParams.get("glamping");
  const midpoint = searchParams.get(MIDPOINT_PARAM);
  const season = searchParams.get("season");
  const content =
    (encoded && courseContent(encoded)) ||
    (season === "christmas" && {
      badge: "🎄 크리스마스 · 연말 데이트",
      title: "크리스마스 데이트 코스\n트리·일루미네이션 명소",
      lines: ["명동 · 종로 · 잠실 · 여의도 · 성수 · 강남 · 해운대 · 서면"],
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
