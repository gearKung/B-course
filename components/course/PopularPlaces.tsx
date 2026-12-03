"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import PlaceDetail from "@/components/course/PlaceDetail";
import PhotoCarousel from "@/components/course/PhotoCarousel";
import { PlusIcon } from "@/components/ui/icons";
import Sheet from "@/components/ui/Sheet";
import {
  CATEGORIES,
  inferCategoryId,
  type CategoryId,
} from "@/lib/course/categories";
import { formatRecentPosts } from "@/lib/course/format";
import { distanceMeters, formatDistance } from "@/lib/course/geo";
import { PROVINCES } from "@/lib/course/regions";
import type { LatLng, Place } from "@/lib/course/types";
import { usePopularPlaces } from "@/lib/course/use-nearby-places";
import { useRainForecast } from "@/lib/course/use-place-info";
import { logEvent } from "@/lib/analytics";
import { sectionDesc, sectionTitle } from "@/components/ui/toss";

type Props = {
  region: LatLng & { name: string; provinceId: string; isHotspot: boolean };
  /** 이미 코스에 담긴 장소 id */
  usedIds: Set<string>;
  /** 코스의 마지막 장소. 있으면 카드마다 거리를 보여주고 "내 코스 근처순"으로 정렬할 수 있다 */
  courseAnchor?: Place | null;
  onAdd: (place: Place, categoryId: CategoryId | null) => void;
};

type SortMode = "popular" | "near";

/** 이보다 멀면 거리 표시를 경고색으로 (담으면 동선이 길어진다) */
const FAR_FROM_COURSE_METERS = 3000;

/** "서울 마포구 동교로 123" → "마포구 동교로" */
function shortAddress(address: string) {
  return address.split(" ").slice(1, 3).join(" ");
}

type Tab = CategoryId | "trend";

/** 한 페이지에 보여주는 개수 (4열 2줄 / 휴대폰 2열 4줄) */
const PAGE_SIZE = 8;
/** 이만큼 기다려도 안 나오면 "처음 찾는 곳이라 오래 걸려요" 안내 */
const SLOW_NOTICE_MS = 3000;

const TABS: { id: Tab; label: string }[] = [
  { id: "trend", label: "🔥 요즘 뜨는" },
  // 카테고리 탭은 글자만 (탭마다 그림 문자가 있으면 어수선하다). "요즘 뜨는"만 강조
  ...CATEGORIES.map((c) => ({ id: c.id, label: c.label })),
];

/** 탭별 추천 기준 안내 */
const CRITERIA: Record<"trend" | "category", string> = {
  trend:
    "화제인 브랜드·메뉴 중 최근 3일 네이버 검색량이 많이 늘어난 순으로, 이 지역 근처 매장을 찾았어요.",
  category:
    "최근 한 달 블로그 후기 수, 네이버 검색량, 네이버 리뷰 수를 합쳐 매긴 순위예요. 요즘 사람들이 실제로 많이 찾고 가는 곳을 먼저 보여줘요.",
};

/** 선택한 지역의 요즘 뜨는 곳 + 카테고리별 인기 장소. 카드를 누르면 사진/리뷰 상세, 버튼으로 바로 담기 */
export default function PopularPlaces({
  region,
  usedIds,
  courseAnchor,
  onAdd,
}: Props) {
  const [tab, setTab] = useState<Tab>("trend");
  const [detail, setDetail] = useState<Place | null>(null);
  const [sortMode, setSortMode] = useState<SortMode>("popular");
  const { places, loading, error } = usePopularPlaces(region, tab);
  const sectionRef = useRef<HTMLElement>(null);
  const forecast = useRainForecast(region);

  // 한 달 동안 아무도 안 본 지역·카테고리는 서버가 네이버 검색을 수십 번 해서 10초쯤 걸린다.
  // 3초 넘게 기다리면 빈 칸만 보여주지 않고 이유를 알려준다 (보통은 보관된 결과라 1초 안에 나온다)
  const loadKey = `${region.provinceId},${region.name},${tab}`;
  const [slowKey, setSlowKey] = useState<string | null>(null);
  useEffect(() => {
    if (!loading) return;
    const timer = setTimeout(() => setSlowKey(loadKey), SLOW_NOTICE_MS);
    return () => clearTimeout(timer);
  }, [loading, loadKey]);
  const showSlowNotice = loading && slowKey === loadKey;

  // 인기 순위는 그대로 두고(rank), 코스가 있으면 마지막 장소에서의 거리를 함께 계산
  const activeSort: SortMode = courseAnchor ? sortMode : "popular";
  const items = useMemo(() => {
    const ranked = places.map((place, i) => ({
      place,
      rank: i + 1,
      fromCourse: courseAnchor ? distanceMeters(courseAnchor, place) : null,
    }));
    return activeSort === "near"
      ? ranked.sort((a, b) => (a.fromCourse ?? 0) - (b.fromCourse ?? 0))
      : ranked;
  }, [places, courseAnchor, activeSort]);

  // 화면이 길어지지 않게 PAGE_SIZE개씩 "페이지"로 옆으로 넘겨 본다. 지역·탭·정렬이 바뀌면 첫 페이지부터
  const listKey = `${region.lat},${region.lng},${tab},${activeSort}`;
  const [paging, setPaging] = useState({ key: listKey, page: 0 });
  const pageCount = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const page =
    paging.key === listKey ? Math.min(paging.page, pageCount - 1) : 0;
  const visibleItems = items.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  function goPage(next: number) {
    setPaging({
      key: listKey,
      page: Math.max(0, Math.min(next, pageCount - 1)),
    });
    // 아래쪽 버튼을 눌렀을 때 목록 머리가 화면 위로 지나가 있으면 처음부터 보이게 올려 준다
    const top = sectionRef.current?.getBoundingClientRect().top ?? 0;
    if (top < 0)
      sectionRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
  }

  // 요즘 뜨는 곳은 업종으로 카테고리를 추정해 담는다
  const add = (place: Place) =>
    onAdd(place, tab === "trend" ? inferCategoryId(place.category) : tab);

  return (
    <section
      ref={sectionRef}
      id="popular"
      className="flex scroll-mt-24 flex-col gap-5 rounded-card bg-white p-5 shadow-card"
    >
      <div className="flex flex-col gap-1">
        <h2 className={sectionTitle}>
          <span className="text-brand">{region.name}</span> 인기 장소
        </h2>
        <p className={sectionDesc}>
          {CRITERIA[tab === "trend" ? "trend" : "category"]}
        </p>
      </div>

      {/* 오늘 비·눈 소식이 있으면 실내 장소(전시·박물관)를 권한다 (기상청 단기예보) */}
      {forecast?.rainy && (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-2xl bg-brand-soft/70 px-4 py-3">
          <p className="text-sm text-ink">
            <b className="font-bold">
              ☔ 오늘 {region.name} {forecast.kind ?? "비"} 소식
              {forecast.fromHour !== null
                ? ` (${forecast.fromHour}시부터)`
                : ""}
            </b>
            <span className="text-ink-sub">
              {" "}
              · 강수확률 {forecast.pop}% · 실내 데이트 장소는 어때요?
            </span>
          </p>
          {tab !== "culture" && (
            <button
              type="button"
              onClick={() => {
                setTab("culture");
                logEvent("weather_indoor");
              }}
              className="h-9 shrink-0 rounded-xl bg-white px-3.5 text-sm font-bold text-brand shadow-sm transition-colors hover:bg-brand hover:text-white"
            >
              실내 장소 보기
            </button>
          )}
          <span className="w-full text-[11px] text-ink-muted">
            날씨: 기상청 단기예보
          </span>
        </div>
      )}

      {courseAnchor && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div
            role="radiogroup"
            aria-label="정렬"
            className="flex rounded-xl bg-surface p-1"
          >
            {(
              [
                ["popular", "인기순"],
                ["near", "내 코스 근처순"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={activeSort === id}
                onClick={() => setSortMode(id)}
                className={`h-8 rounded-lg px-3 text-xs font-semibold transition-all ${
                  activeSort === id
                    ? "bg-white text-ink shadow-sm"
                    : "text-ink-muted hover:text-ink-sub"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="min-w-0 truncate text-xs text-ink-muted">
            거리 기준:{" "}
            <b className="font-semibold text-ink-sub">{courseAnchor.name}</b>{" "}
            (코스 마지막 장소)
          </span>
        </div>
      )}

      <div className="scrollbar-none -mx-5 flex gap-2 overflow-x-auto px-5 md:mx-0 md:flex-wrap md:overflow-visible md:px-0">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`h-9 shrink-0 rounded-full px-3.5 text-sm font-semibold transition-colors ${
              t.id === tab
                ? "bg-ink text-white"
                : "bg-surface text-ink-sub hover:bg-line-soft"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && <PopularError error={error} region={region} />}
      {showSlowNotice && (
        <p role="status" className="mb-3 text-sm text-ink-muted">
          이 지역·카테고리는 처음 찾는 거라 10초쯤 걸려요. 한 번 찾아 두면 다음부터는 누구나 바로 볼 수 있어요.
        </p>
      )}
      {!loading && !error && places.length === 0 && (
        <p className="py-8 text-center text-sm text-ink-muted">
          {tab === "trend"
            ? "이 지역 근처엔 아직 요즘 뜨는 곳이 없어요. 세부 지역을 해제해 시·도 전체로 넓히거나 다른 카테고리를 골라보세요."
            : "이 지역에서 찾은 장소가 없어요. 다른 카테고리나 세부 지역을 골라보세요."}
        </p>
      )}

      {/* 2열(모바일·태블릿) / 4열(데스크톱): 8개 = 4줄 / 2줄로 딱 맞게. 양옆 가운데에 페이지 넘기기 화살표 */}
      <div className="relative">
        <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {loading &&
            Array.from({ length: PAGE_SIZE }, (_, i) => (
              <li
                key={i}
                className="flex flex-col overflow-hidden rounded-2xl bg-surface-soft"
              >
                <span className="aspect-[4/3] animate-pulse bg-surface" />
                <span className="m-3 h-10 animate-pulse rounded-lg bg-surface" />
              </li>
            ))}

          {!loading &&
            visibleItems.map(({ place, rank, fromCourse }) => {
              const used = usedIds.has(place.id);
              return (
                <li
                  key={place.id}
                  className="group flex flex-col overflow-hidden rounded-2xl bg-surface-soft transition-all duration-200 hover:-translate-y-1 hover:bg-white hover:shadow-card-hover"
                >
                  {/* 사진은 옆으로 넘겨 볼 수 있어 버튼 밖에 둔다 (누르면 상세 보기) */}
                  <div className="relative">
                    <PhotoCarousel
                      place={place}
                      onOpen={() => setDetail(place)}
                      className="aspect-[4/3] w-full"
                    />
                    <span className="pointer-events-none absolute left-2 top-2 flex h-6 min-w-6 items-center justify-center rounded-full bg-ink/80 px-1.5 text-xs font-bold text-white">
                      {rank}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDetail(place)}
                    className="flex flex-1 flex-col text-left"
                  >
                    <span className="flex flex-col gap-0.5 px-3 pt-3">
                      <span className="line-clamp-1 text-[15px] font-bold text-ink">
                        {place.name}
                      </span>
                      <span className="line-clamp-1 text-xs text-ink-muted">
                        {place.category.split(" > ").slice(-1)[0]} ·{" "}
                        {shortAddress(place.address)}
                      </span>
                      {fromCourse !== null && (
                        <span
                          className={`text-xs font-semibold ${fromCourse > FAR_FROM_COURSE_METERS ? "text-danger" : "text-brand"}`}
                        >
                          내 코스에서 {formatDistance(fromCourse)}
                        </span>
                      )}
                      {/* 추천 근거: 최근 한 달 후기 수 (+ 새로 생긴 곳 표시) */}
                      {place.recentPosts !== undefined &&
                        (place.recentPosts > 0 ? (
                          <span className="text-xs text-ink-sub">
                            최근 한 달 후기{" "}
                            <b className="font-bold text-ink">
                              {formatRecentPosts(place.recentPosts)}
                            </b>
                          </span>
                        ) : (
                          // 후기가 끊긴 곳은 문을 닫았거나 영업이 바뀌었을 수 있어 알려 준다
                          <span className="text-xs text-ink-muted">
                            최근 한 달 후기 적음 · 방문 전 확인
                          </span>
                        ))}
                      {/* 작은 표시는 하나만: 유행 배지·새로 뜨는 곳이 있으면 검색 많음은 생략 */}
                      {place.searchHot && !place.badge && !place.isNewHot && (
                        <span className="mt-1 w-fit rounded-full bg-surface px-2 py-0.5 text-[11px] font-bold text-ink-sub">
                          🔍 요즘 검색 많은 곳
                        </span>
                      )}
                      {place.isNewHot && (
                        <span className="mt-1 w-fit rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-bold text-brand-strong">
                          🆕 새로 뜨는 곳
                        </span>
                      )}
                      {place.badge && (
                        <span className="mt-1 w-fit max-w-full truncate rounded-full bg-danger/10 px-2 py-0.5 text-[11px] font-semibold text-danger">
                          {place.badge}
                        </span>
                      )}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={used}
                    onClick={() => add(place)}
                    className="m-3 flex h-9 items-center justify-center gap-1 rounded-xl bg-white text-sm font-semibold text-brand shadow-sm transition-colors hover:bg-brand hover:text-white disabled:bg-transparent disabled:text-ink-muted disabled:shadow-none"
                  >
                    {used ? (
                      "코스에 담김 ✓"
                    ) : (
                      <>
                        <PlusIcon className="h-4 w-4" /> 코스에 담기
                      </>
                    )}
                  </button>
                </li>
              );
            })}
        </ul>

        {!loading && pageCount > 1 && (
          <>
            {/* 목록 양 끝에 붙어 있고, 목록이 길면(휴대폰) 화면 가운데 높이를 따라 내려온다 */}
            <div className="pointer-events-none absolute inset-y-0 -left-4 flex items-start sm:-left-5">
              <button
                type="button"
                onClick={() => goPage(page - 1)}
                disabled={page === 0}
                aria-label="이전 장소들"
                className="pointer-events-auto sticky top-[calc(50vh-20px)] flex h-9 w-9 items-center justify-center rounded-full bg-white text-lg sm:h-11 sm:w-11 sm:text-xl font-bold text-ink shadow-card-hover ring-1 ring-line-soft transition-all hover:bg-ink hover:text-white disabled:pointer-events-none disabled:opacity-0"
              >
                ‹
              </button>
            </div>
            <div className="pointer-events-none absolute inset-y-0 -right-4 flex items-start sm:-right-5">
              <button
                type="button"
                onClick={() => goPage(page + 1)}
                disabled={page >= pageCount - 1}
                aria-label="다음 장소들"
                className="pointer-events-auto sticky top-[calc(50vh-20px)] flex h-9 w-9 items-center justify-center rounded-full bg-white text-lg sm:h-11 sm:w-11 sm:text-xl font-bold text-ink shadow-card-hover ring-1 ring-line-soft transition-all hover:bg-ink hover:text-white disabled:pointer-events-none disabled:opacity-0"
              >
                ›
              </button>
            </div>
          </>
        )}
      </div>

      {!loading && pageCount > 1 && (
        <nav
          aria-label="인기 장소 페이지"
          className="flex flex-col items-center gap-2"
        >
          <div className="flex items-center gap-2">
            <ol className="flex items-center gap-1">
              {Array.from({ length: pageCount }, (_, i) => (
                <li key={i}>
                  <button
                    type="button"
                    onClick={() => goPage(i)}
                    aria-label={`${i + 1}페이지`}
                    aria-current={i === page ? "page" : undefined}
                    className={`h-9 min-w-9 rounded-full px-2 text-sm font-bold transition-colors ${
                      i === page
                        ? "bg-ink text-white"
                        : "text-ink-muted hover:bg-surface"
                    }`}
                  >
                    {i + 1}
                  </button>
                </li>
              ))}
            </ol>
          </div>
          <span className="text-xs text-ink-muted">
            {items.length}곳 중 {page * PAGE_SIZE + 1}–
            {Math.min((page + 1) * PAGE_SIZE, items.length)}번째
          </span>
        </nav>
      )}

      {detail && (
        <Sheet title={detail.name} onClose={() => setDetail(null)}>
          <PlaceDetail
            place={detail}
            used={usedIds.has(detail.id)}
            actionLabel="코스에 담기"
            onBack={() => setDetail(null)}
            onPick={() => {
              add(detail);
              setDetail(null);
            }}
          />
        </Sheet>
      )}
    </section>
  );
}

/**
 * 인기 장소를 못 불러왔을 때 (대부분 네이버 하루 한도 초과·검색 몰림): 빨간 오류 대신 부드럽게 안내하고,
 * 미리 만들어 둔 동네 가이드 페이지로 보낸다. 가이드 페이지는 하루 한 번 만들어 두는 페이지라 한도가 바닥나도 장소 목록이 보인다
 */
function PopularError({ error, region }: { error: string; region: Props["region"] }) {
  const busy = /한도|몰렸/.test(error);
  const hotspot = region.isHotspot ? PROVINCES.find((p) => p.id === region.provinceId)?.hotspots.find((h) => h.name === region.name) : null;
  const guide = hotspot ? `/area/${region.provinceId}/${hotspot.id}` : `/area/${region.provinceId}`;
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
      <p className="text-[15px] font-bold text-ink">{busy ? "지금은 인기 장소를 새로 불러오기 어려워요" : "인기 장소를 불러오지 못했어요"}</p>
      <p className={sectionDesc}>
        {busy ? "찾는 분이 많아 검색이 잠시 쉬고 있어요. 대신 동네 가이드에서 인기 맛집·카페·가볼만한곳을 볼 수 있어요." : "잠시 후 다시 시도하거나, 동네 가이드에서 인기 장소를 볼 수 있어요."}
      </p>
      <Link
        href={guide}
        onClick={() => logEvent("popular_guide_fallback", { busy })}
        className="mt-1 inline-flex h-10 items-center rounded-full bg-brand-soft px-4 text-sm font-bold text-brand transition-colors hover:bg-brand hover:text-white"
      >
        {region.name} 인기 맛집·카페·가볼만한곳 보기 →
      </Link>
    </div>
  );
}
