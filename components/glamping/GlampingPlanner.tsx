"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import ScheduleList from "@/components/course/ScheduleList";
import NaverPhoto from "@/components/ui/NaverPhoto";
import { logEvent } from "@/lib/analytics";
import { naverPlaceSearchUrl } from "@/lib/course/naver-links";
import { buildSchedule } from "@/lib/course/schedule";
import { encodeCourse, SHARE_PARAM } from "@/lib/course/share";
import type { CourseSnapshot, Place, PlacePhoto } from "@/lib/course/types";
import type { Glamping } from "@/lib/glamping";

type Props = {
  areaName: string;
  glampings: Glamping[];
  /** glampings와 같은 순서. i번째 글램핑장을 숙소로 짠 1박 2일 코스 */
  courses: CourseSnapshot[];
  /** 시간표 장소 옆에 붙일 사진 (장소 id → 사진) */
  photos: Record<string, PlacePhoto>;
  /** 조건 버튼에서 앞에 둘 태그 (겨울엔 온수풀·불멍·난방) */
  priorityFeatures?: string[];
};

const card = "flex flex-col gap-4 rounded-card bg-white p-5 shadow-card";
const lastCategory = (p: Place) => p.category.split(" > ").slice(-1)[0];
/** "경기 가평군 가평읍 북한강변로 123" → "가평읍 북한강변로" */
const shortAddress = (address: string) => address.split(" ").slice(2, 4).join(" ");

/**
 * 글램핑 지역 페이지의 "1박 2일 코스 + 인기 글램핑장 목록".
 * 처음엔 인기 1위 글램핑장 코스를 보여주고, 목록에서 다른 글램핑장을 고르면 그곳을 숙소로 짠 코스로 바꾼다.
 * (코스는 서버에서 글램핑장마다 미리 짜 두었다 → 고를 때 네이버 검색을 다시 하지 않는다)
 */
export default function GlampingPlanner({ areaName, glampings, courses, photos, priorityFeatures = [] }: Props) {
  const [selected, setSelected] = useState(0);
  /** 조건 버튼으로 고른 시설 태그 (null = 전체) */
  const [feature, setFeature] = useState<string | null>(null);
  const courseRef = useRef<HTMLElement>(null);
  const camp = glampings[selected];
  const course = courses[selected];

  // 조건 버튼: 이 지역 글램핑장에 붙은 시설 태그 (해당하는 곳이 있는 태그만). 계절 태그(겨울: 온수풀·불멍·난방)를 먼저, 나머지는 많은 순
  const features = useMemo(() => {
    const counts = new Map<string, number>();
    for (const g of glampings) for (const f of g.features) counts.set(f, (counts.get(f) ?? 0) + 1);
    const rank = (label: string) => {
      const i = priorityFeatures.indexOf(label);
      return i < 0 ? priorityFeatures.length : i;
    };
    return [...counts].sort((a, b) => rank(a[0]) - rank(b[0]) || b[1] - a[1]);
  }, [glampings, priorityFeatures]);
  // 순위(몇 위)는 전체 목록 기준 그대로 두고 조건에 맞는 곳만 보여준다
  const shown = glampings.map((g, i) => ({ g, i })).filter(({ g }) => !feature || g.features.includes(feature));

  function chooseFeature(next: string | null) {
    setFeature(next);
    if (next) logEvent("glamping_filter", { feature: next });
  }

  const schedule = useMemo(() => (course?.startTime ? buildSchedule(course.stops, course.startTime, course.travelPref ?? "car") : null), [course]);
  const coursePath = useMemo(() => (course ? `/?${SHARE_PARAM}=${encodeCourse(course)}` : null), [course]);

  function pick(index: number) {
    setSelected(index);
    logEvent("glamping_pick", { rank: index + 1 });
    // 목록은 코스 아래에 있으므로, 고르면 바뀐 코스가 보이게 위로 올린다
    courseRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <>
      {camp && course && schedule && (
        <section id="course" ref={courseRef} className={`${card} scroll-mt-20 ring-2 ring-brand/20`}>
          <div className="flex flex-col gap-1.5">
            <span className="w-fit rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-bold text-brand">
              {areaName} 인기 {selected + 1}위 글램핑장 기준
            </span>
            <h2 className="text-lg font-bold leading-snug text-ink">🏕️ {camp.name} 1박 2일 코스</h2>
            <p className="text-[13px] leading-5 text-ink-muted">
              이 글램핑장을 숙소로, 가까운 볼거리·장보기·카페·맛집을 묶었어요. 아래 목록에서 다른 글램핑장을 고르면 그곳에 맞춰 코스를 다시 짜 드려요.
            </p>
          </div>
          <ScheduleList schedule={schedule} photos={photos} />
          <div className="flex flex-col gap-2 sm:flex-row">
            {coursePath && (
              <Link
                href={coursePath}
                onClick={() => logEvent("glamping_start", { rank: selected + 1 })}
                className="flex h-14 items-center justify-center rounded-2xl bg-brand px-8 text-base font-bold text-white transition-colors hover:bg-brand-strong"
              >
                이 코스로 시작하기 →
              </Link>
            )}
            <a
              href="#glampings"
              className="flex h-14 items-center justify-center rounded-2xl bg-surface px-6 text-[15px] font-bold text-ink-sub transition-colors hover:bg-brand-soft hover:text-brand"
            >
              다른 글램핑장 고르기 ↓
            </a>
          </div>
          <p className="text-xs text-ink-muted">이동 시간은 거리로 계산한 예상치예요. 코스로 시작하면 장소를 바꾸거나 더할 수 있어요.</p>
        </section>
      )}

      <section id="glampings" className={`${card} scroll-mt-20`}>
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-bold text-ink">🏕️ {areaName} 인기 글램핑장</h2>
          <p className="text-[13px] leading-5 text-ink-muted">
            네이버 리뷰가 많은 순이에요. 글램핑장을 누르면 그곳을 숙소로 1박 2일 코스를 다시 짜 드려요. 시설 태그는 블로그 글을 바탕으로 추정한 거라, 예약 전에 꼭
            확인하세요.
          </p>
        </div>
        {features.length > 0 && (
          <div role="group" aria-label="조건으로 고르기" className="scrollbar-none -mx-5 flex gap-1.5 overflow-x-auto px-5 sm:mx-0 sm:flex-wrap sm:px-0">
            {[[null, glampings.length] as const, ...features].map(([label, count]) => {
              const active = feature === label;
              return (
                <button
                  key={label ?? "all"}
                  type="button"
                  aria-pressed={active}
                  onClick={() => chooseFeature(label)}
                  className={`flex h-9 shrink-0 items-center gap-1 rounded-full px-3.5 text-sm font-bold transition-colors ${
                    active ? "bg-ink text-white" : "bg-surface text-ink-sub hover:bg-brand-soft hover:text-brand"
                  }`}
                >
                  {label ?? "전체"}
                  <span className={active ? "text-white/70" : "text-ink-muted"}>{count}</span>
                </button>
              );
            })}
          </div>
        )}
        {glampings.length === 0 ? (
          <p className="py-4 text-sm text-ink-muted">글램핑장 정보를 불러오지 못했어요. 잠시 후 다시 확인해주세요.</p>
        ) : (
          <ol className="grid gap-2.5 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
            {shown.map(({ g, i }) => (
              <li key={g.id}>
                <GlampingCard glamping={g} index={i} selected={i === selected} onPick={() => pick(i)} />
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}

/**
 * 글램핑장 카드: 사진·이름을 누르면 이곳으로 코스를 짜고, 아래 줄은 네이버(사진·가격·예약)로 간다.
 * 휴대폰은 왼쪽 사진 + 오른쪽 글, 큰 화면은 위 사진 + 아래 글
 */
function GlampingCard({ glamping, index, selected, onPick }: { glamping: Glamping; index: number; selected: boolean; onPick: () => void }) {
  return (
    <div
      className={`flex h-full flex-col overflow-hidden rounded-2xl bg-surface-soft transition-shadow ${selected ? "ring-2 ring-brand" : ""}`}
    >
      <button
        type="button"
        onClick={onPick}
        aria-pressed={selected}
        className="group flex flex-1 gap-3 p-2.5 text-left transition-colors hover:bg-brand-soft/60 sm:flex-col sm:gap-0 sm:p-0"
      >
        <span className="relative shrink-0">
          <NaverPhoto
            photo={glamping.photo}
            alt={`${glamping.name} 사진`}
            className="h-28 w-28 rounded-xl sm:aspect-[16/10] sm:h-auto sm:w-full sm:rounded-none"
          />
          <span
            className={`absolute left-1.5 top-1.5 flex h-7 min-w-7 items-center justify-center rounded-full px-2 text-xs font-extrabold shadow-sm ${
              index < 3 ? "bg-brand text-white" : "bg-white/95 text-ink"
            }`}
          >
            {index + 1}위
          </span>
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1 sm:p-3.5">
          <span className="line-clamp-2 text-[15px] font-bold leading-snug text-ink">{glamping.name}</span>
          <span className="truncate text-xs text-ink-muted">
            {lastCategory(glamping)} · {shortAddress(glamping.address)}
          </span>
          {glamping.features.length > 0 && (
            <span className="mt-0.5 flex flex-wrap gap-1">
              {glamping.features.map((f) => (
                <span key={f} className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-ink-sub">
                  {f}
                </span>
              ))}
            </span>
          )}
          <span className={`mt-auto pt-1 text-[13px] font-bold ${selected ? "text-brand" : "text-ink-sub group-hover:text-brand"}`}>
            {selected ? "✓ 지금 코스의 숙소예요" : "이곳으로 코스 짜기 →"}
          </span>
        </span>
      </button>
      <a
        href={naverPlaceSearchUrl(glamping)}
        target="_blank"
        rel="noopener noreferrer"
        className="border-t border-line-soft px-3.5 py-2.5 text-xs font-semibold text-naver hover:underline"
      >
        네이버에서 사진·가격·예약 확인 ↗
      </a>
    </div>
  );
}
