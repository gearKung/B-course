import "server-only";
import { CHRISTMAS_AREAS, isChristmasSeason } from "@/lib/christmas";
import type { SeasonAreaRef } from "@/lib/season";
import { isAfterChristmas, isYearEndSeason, YEAREND_AREAS } from "@/lib/yearend";

export type SeasonLink = { href: string; label: string; variant: "christmas" | "yearend" };

/**
 * 동네 페이지(/area/…) 위쪽에 걸 시즌 페이지 링크.
 * 동네 페이지는 검색에 이미 잘 잡혀서, 시즌 동안 여기서 크리스마스·연말 페이지의 그 동네 탭으로 바로 넘겨 준다 (방문자·검색 로봇 모두).
 * - 세부 지역(명동·잠실…): 그 동네 탭이 있을 때만, 탭으로 바로 (/christmas#myeongdong)
 * - 시·도(서울·부산…): 그 시·도에 탭이 하나라도 있으면 페이지로
 * - 크리스마스: 11월 ~ 12월 25일 / 연말·새해: 12월 ~ 1월 1일 (12월엔 둘 다)
 * 동네 페이지는 하루 한 번 다시 그려져서 날짜가 바뀌면 하루 안에 따라 바뀐다
 */
export function seasonLinks(provinceId: string, hotspotId: string | null, name: string, now = new Date()): SeasonLink[] {
  const has = (areas: SeasonAreaRef[]) =>
    areas.some((a) => a.provinceId === provinceId && (hotspotId === null || a.hotspotId === hotspotId));
  const anchor = hotspotId ? `#${hotspotId}` : "";
  const links: SeasonLink[] = [];
  if (isChristmasSeason(now) && !isAfterChristmas(now) && has(CHRISTMAS_AREAS)) {
    links.push({ href: `/christmas${anchor}`, label: `🎄 ${name} 크리스마스 데이트 코스 · 트리 명소 보기 →`, variant: "christmas" });
  }
  if (isYearEndSeason(now) && has(YEAREND_AREAS)) {
    links.push({ href: `/yearend${anchor}`, label: `🎆 ${name} 연말·새해 데이트 코스 · 해넘이·해돋이 명소 보기 →`, variant: "yearend" });
  }
  return links;
}
