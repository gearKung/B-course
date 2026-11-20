"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import ScheduleList from "@/components/course/ScheduleList";
import NaverPhoto from "@/components/ui/NaverPhoto";
import { logEvent, type AnalyticsEvent } from "@/lib/analytics";
import { naverPlaceSearchUrl } from "@/lib/course/naver-links";
import { buildSchedule } from "@/lib/course/schedule";
import { encodeCourse, SHARE_PARAM } from "@/lib/course/share";
import type { CourseSnapshot, Place, PlacePhoto } from "@/lib/course/types";

type PhotoPlace = Place & { photo: PlacePhoto | null };
type Mode = "evening" | "morning";
export type SeasonVariant = "christmas" | "yearend";

/** 시즌마다 다른 문구·색 (서버에서 함수를 넘길 수 없어 화면 쪽에 둔다) */
const COPY: Record<
  SeasonVariant,
  {
    pickEvent: AnalyticsEvent;
    startEvent: AnalyticsEvent;
    badge: (spot: string) => string;
    title: (keyword: string, mode: Mode) => string;
    desc: (mode: Mode) => string;
    spotsTitle: (keyword: string) => string;
    spotAlt: (name: string) => string;
    spotEmoji: string;
    spotLink: string;
    dinnerTitle: (keyword: string) => string;
    /** 코스 상자 테두리 / 배지 / 고른 카드 테두리 / 고른 카드 글자 (Tailwind가 찾을 수 있게 통째로 적는다) */
    ring: string;
    badgeClass: string;
    selectedRing: string;
    selectedText: string;
  }
> = {
  christmas: {
    pickEvent: "christmas_pick",
    startEvent: "christmas_start",
    badge: (spot) => `🎄 ${spot} 중심 코스`,
    title: (kw) => `${kw} 크리스마스 데이트 코스`,
    desc: () => "오후 카페 → 해 질 무렵 트리·조명 → 저녁 레스토랑 순서로 묶었어요. 아래에서 다른 명소를 고르면 그곳에 맞춰 코스를 다시 짜 드려요.",
    spotsTitle: (kw) => `🎄 ${kw} 트리·일루미네이션 명소`,
    spotAlt: (name) => `${name} 크리스마스 사진`,
    spotEmoji: "🎄",
    spotLink: "점등 기간·운영 시간 ↗",
    dinnerTitle: (kw) => `🍷 ${kw} 크리스마스 디너 레스토랑`,
    ring: "ring-danger/20",
    badgeClass: "bg-danger/10 text-danger",
    selectedRing: "ring-danger",
    selectedText: "text-danger",
  },
  yearend: {
    pickEvent: "yearend_pick",
    startEvent: "yearend_start",
    badge: (spot) => `🎆 ${spot} 중심 코스`,
    title: (kw, mode) => (mode === "morning" ? `${kw} 새해 해돋이 코스` : `${kw} 연말 데이트 코스`),
    desc: (mode) =>
      mode === "morning"
        ? "해 뜨기 전에 도착해 새해 첫 해를 보고, 근처 카페에서 몸을 녹인 뒤 새해 첫 식사까지 묶었어요."
        : "오후 카페 → 해 질 녘 해넘이·야경 → 연말 디너 → 카운트다운 명소 순서로 묶었어요. 아래에서 다른 명소를 고르면 그곳에 맞춰 코스를 다시 짜 드려요.",
    spotsTitle: (kw) => `🎆 ${kw} 해넘이·카운트다운·해돋이 명소`,
    spotAlt: (name) => `${name} 연말·새해 사진`,
    spotEmoji: "🎆",
    spotLink: "행사·운영 시간 확인 ↗",
    dinnerTitle: (kw) => `🍷 ${kw} 연말 디너 레스토랑`,
    ring: "ring-brand/20",
    badgeClass: "bg-brand-soft text-brand",
    selectedRing: "ring-brand",
    selectedText: "text-brand",
  },
};

type Props = {
  variant: SeasonVariant;
  /** 탭 id (동네 id). 같은 화면에 동네가 여러 개라 목록 주소(#)를 구분한다 */
  areaId: string;
  /** "명동", "잠실 송파" */
  keyword: string;
  spots: PhotoPlace[];
  dinner: PhotoPlace[];
  /** spots와 같은 순서. i번째 명소를 중심으로 짠 저녁 코스 */
  courses: CourseSnapshot[];
  /** spots와 같은 순서. 아침(해돋이) 코스, 없으면 null (연말 페이지만) */
  morningCourses?: (CourseSnapshot | null)[];
  photos: Record<string, PlacePhoto>;
};

const lastCategory = (p: Place) => p.category.split(" > ").slice(-1)[0];
/** "서울 중구 명동길 74" → "중구 명동길" */
const shortAddress = (address: string) => address.split(" ").slice(1, 3).join(" ");

/**
 * 시즌 페이지(크리스마스·연말) 동네 탭 본문: 명소 중심 코스 + 명소 사진 카드 + 디너 레스토랑.
 * 처음엔 첫 번째 명소 코스를 보여주고, 다른 명소를 고르면 그곳 근처 카페·레스토랑으로 짠 코스로 바꾼다
 * (코스는 서버에서 명소마다 미리 짜 두어 고를 때 네이버 검색을 다시 하지 않는다).
 * 연말 페이지는 해돋이를 볼 수 있는 명소면 "12월 31일 저녁 / 1월 1일 해돋이" 코스를 바꿔 볼 수 있다
 */
export default function SeasonPlanner({ variant, areaId, keyword, spots, dinner, courses, morningCourses = [], photos }: Props) {
  const copy = COPY[variant];
  const [selected, setSelected] = useState(0);
  const [mode, setMode] = useState<Mode>("evening");
  const courseRef = useRef<HTMLDivElement>(null);
  const spot = spots[selected];
  const morning = morningCourses[selected] ?? null;
  // 해돋이 코스가 없는 명소를 고르면 저녁 코스로
  const shownMode: Mode = mode === "morning" && morning ? "morning" : "evening";
  const course = shownMode === "morning" ? morning : courses[selected];
  const schedule = useMemo(() => (course?.startTime ? buildSchedule(course.stops, course.startTime, course.travelPref ?? "transit") : null), [course]);
  const coursePath = useMemo(() => (course ? `/?${SHARE_PARAM}=${encodeCourse(course)}` : null), [course]);

  function pick(index: number) {
    setSelected(index);
    logEvent(copy.pickEvent, { area: areaId, rank: index + 1 });
    courseRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <>
      {spot && course && schedule && (
        <div ref={courseRef} className={`flex scroll-mt-20 flex-col gap-4 rounded-2xl p-4 ring-2 ${copy.ring} sm:p-5`}>
          <div className="flex flex-col gap-1.5">
            <span className={`w-fit rounded-full px-2.5 py-0.5 text-xs font-bold ${copy.badgeClass}`}>{copy.badge(spot.name)}</span>
            <h3 className="text-[17px] font-bold leading-snug text-ink">{copy.title(keyword, shownMode)}</h3>
            <p className="text-[13px] leading-5 text-ink-muted">{copy.desc(shownMode)}</p>
          </div>
          {morning && (
            <div role="group" aria-label="코스 시간 고르기" className="flex w-fit gap-1 rounded-full bg-surface p-1">
              {(
                [
                  ["evening", "🌇 12월 31일 저녁"],
                  ["morning", "🌅 1월 1일 해돋이"],
                ] as const
              ).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={shownMode === m}
                  onClick={() => setMode(m)}
                  className={`h-8 rounded-full px-3.5 text-[13px] font-bold transition-colors ${
                    shownMode === m ? "bg-white text-ink shadow-sm" : "text-ink-muted hover:text-ink"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <ScheduleList schedule={schedule} photos={photos} />
          <div className="flex flex-col gap-2 sm:flex-row">
            {coursePath && (
              <Link
                href={coursePath}
                onClick={() => logEvent(copy.startEvent, { area: areaId, rank: selected + 1, mode: shownMode })}
                className="flex items-center justify-center rounded-2xl bg-brand px-6 py-3.5 text-[15px] font-bold text-white transition-colors hover:bg-brand-strong"
              >
                이 코스로 시작하기 →
              </Link>
            )}
            <a
              href={`#spots-${areaId}`}
              className="flex items-center justify-center rounded-2xl bg-surface px-5 py-3.5 text-[15px] font-bold text-ink-sub transition-colors hover:bg-brand-soft hover:text-brand"
            >
              다른 명소 고르기 ↓
            </a>
          </div>
          <p className="text-xs text-ink-muted">이동 시간은 대중교통 기준 예상치예요. 코스로 시작하면 장소를 바꾸거나 더할 수 있어요.</p>
        </div>
      )}

      {spots.length > 0 && (
        <div id={`spots-${areaId}`} className="flex scroll-mt-20 flex-col gap-2">
          <h3 className="text-[15px] font-bold text-ink">{copy.spotsTitle(keyword)}</h3>
          <ol className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
            {spots.map((p, i) => (
              <li key={p.id}>
                <SpotCard place={p} index={i} selected={i === selected} onPick={() => pick(i)} variant={variant} />
              </li>
            ))}
          </ol>
        </div>
      )}

      {dinner.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-[15px] font-bold text-ink">{copy.dinnerTitle(keyword)}</h3>
          <ol className="grid gap-2 sm:grid-cols-2">
            {dinner.map((p, i) => (
              <li key={p.id}>
                <a
                  href={naverPlaceSearchUrl(p)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-3 rounded-2xl bg-surface-soft p-2.5 transition-colors hover:bg-brand-soft/60"
                >
                  <span className="relative shrink-0">
                    <NaverPhoto photo={p.photo} alt={p.name} fallback="🍷" className="h-16 w-16 rounded-xl text-2xl" />
                    <span className="absolute -left-1 -top-1 flex h-6 min-w-6 items-center justify-center rounded-full bg-ink px-1.5 text-[11px] font-bold text-white ring-2 ring-white">
                      {i + 1}
                    </span>
                  </span>
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="truncate text-[15px] font-bold text-ink">{p.name}</span>
                    <span className="truncate text-xs text-ink-muted">
                      {lastCategory(p)} · {shortAddress(p.address)}
                    </span>
                  </span>
                </a>
              </li>
            ))}
          </ol>
        </div>
      )}
    </>
  );
}

/** 명소 카드: 사진·이름을 누르면 이곳 중심으로 코스를 짜고, 아래 줄은 네이버 지도(운영 시간·행사 기간 확인)로 간다 */
function SpotCard({
  place,
  index,
  selected,
  onPick,
  variant,
}: {
  place: PhotoPlace;
  index: number;
  selected: boolean;
  onPick: () => void;
  variant: SeasonVariant;
}) {
  const copy = COPY[variant];
  return (
    <div className={`flex h-full flex-col overflow-hidden rounded-2xl bg-surface-soft ${selected ? `ring-2 ${copy.selectedRing}` : ""}`}>
      <button
        type="button"
        onClick={onPick}
        aria-pressed={selected}
        className="group flex flex-1 flex-col text-left transition-colors hover:bg-brand-soft/60"
      >
        <span className="relative">
          <NaverPhoto photo={place.photo} alt={copy.spotAlt(place.name)} fallback={copy.spotEmoji} className="aspect-[4/3] w-full" />
          <span className="absolute left-1.5 top-1.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-white/95 px-1.5 text-[11px] font-extrabold text-ink shadow-sm">
            {index + 1}
          </span>
        </span>
        <span className="flex flex-1 flex-col gap-0.5 p-2.5">
          <span className="line-clamp-2 text-sm font-bold leading-snug text-ink">{place.name}</span>
          <span className="truncate text-[11px] text-ink-muted">
            {lastCategory(place)} · {shortAddress(place.address)}
          </span>
          <span className={`mt-auto pt-1 text-xs font-bold ${selected ? copy.selectedText : "text-ink-sub group-hover:text-brand"}`}>
            {selected ? "✓ 지금 코스 중심" : "이곳으로 코스 짜기 →"}
          </span>
        </span>
      </button>
      <a
        href={naverPlaceSearchUrl(place)}
        target="_blank"
        rel="noopener noreferrer"
        className="border-t border-line-soft px-2.5 py-2 text-[11px] font-semibold text-naver hover:underline"
      >
        {copy.spotLink}
      </a>
    </div>
  );
}
