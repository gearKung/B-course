"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { logEvent } from "@/lib/analytics";
import { buildAutoCourse } from "@/lib/course/auto-course";
import { formatMinutes, TRAVEL_LABELS } from "@/lib/course/geo";
import { PROVINCES } from "@/lib/course/regions";
import { buildSchedule, formatClock } from "@/lib/course/schedule";
import { encodeCourse, SHARE_PARAM } from "@/lib/course/share";
import type { CourseSnapshot } from "@/lib/course/types";
import { findDateType, type DateTypeId } from "@/lib/date-test";

const REGION_KEY = "bcourse:test-region:v1";
const DEFAULT_REGION = "seoul.seongsu";

/** 고를 수 있는 동네: 시·도별 세부 동네 (테스트 결과 코스는 동네 단위가 자연스럽다) */
const REGION_OPTIONS = PROVINCES.map((p) => ({ province: p, spots: p.hotspots }));

function regionFrom(value: string) {
  const [pid, hid] = value.split(".");
  const province = PROVINCES.find((p) => p.id === pid);
  const hotspot = province?.hotspots.find((h) => h.id === hid);
  return province && hotspot ? { ...hotspot, provinceId: province.id, isHotspot: true, label: `${province.name} ${hotspot.name}` } : null;
}

/** 결과 유형에 맞춘 코스: 동네를 고르면 그 유형의 코스 틀로 인기 장소를 채운다. "다른 코스"로 다시 짜기 */
export default function TestResultCourse({ typeId }: { typeId: DateTypeId }) {
  const type = findDateType(typeId)!;
  const [regionValue, setRegionValue] = useState(DEFAULT_REGION);
  const [course, setCourse] = useState<CourseSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function build(value: string, avoidFirst?: string) {
    const region = regionFrom(value);
    if (!region) return;
    setLoading(true);
    setError(null);
    try {
      const next = await buildAutoCourse(region, {
        steps: type.steps,
        startTime: type.startTime,
        title: `${type.emoji} ${type.name}의 ${region.name.replace(/·/g, " ")} 데이트 코스`,
        avoidFirst,
      });
      if (!next) setError("이 동네에선 코스를 짤 장소를 충분히 찾지 못했어요. 다른 동네를 골라 보세요.");
      setCourse(next);
      logEvent("test_course", { type: type.id, region: value });
    } catch {
      setError("코스를 짜지 못했어요. 잠시 후 다시 시도해 주세요.");
    } finally {
      setLoading(false);
    }
  }

  // 지난번에 고른 동네로 바로 한 번 짠다 (브라우저 저장소는 화면이 뜬 뒤에만 읽을 수 있다)
  useEffect(() => {
    let saved = DEFAULT_REGION;
    try {
      const value = localStorage.getItem(REGION_KEY);
      if (value && regionFrom(value)) saved = value;
    } catch {
      // 저장소를 못 쓰면 기본 동네로
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRegionValue(saved);
    void build(saved);
    // 첫 화면에서 한 번만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function changeRegion(value: string) {
    setRegionValue(value);
    try {
      localStorage.setItem(REGION_KEY, value);
    } catch {
      // 무시
    }
    void build(value);
  }

  const schedule = course?.startTime ? buildSchedule(course.stops, course.startTime, course.travelPref ?? "transit") : null;
  // 칸 이름: 코스 틀을 순서대로 따라가며 같은 업종인 다음 칸 (카페가 두 번이면 "카페" → "디저트 2차"). 못 찾은 칸은 건너뛴 것
  const labels: (string | undefined)[] = [];
  let cursor = 0;
  for (const item of schedule?.items ?? []) {
    const cat = item.stop.categoryId;
    const at = type.steps.findIndex((s, i) => i >= cursor && (s.categoryId === cat || s.fallback === cat));
    labels.push(at >= 0 ? type.steps[at].label : undefined);
    if (at >= 0) cursor = at + 1;
  }
  const href = course ? `/?${SHARE_PARAM}=${encodeCourse(course)}` : null;

  return (
    <section className="flex flex-col gap-4 rounded-card bg-white p-5 shadow-card">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-extrabold text-ink">
          {type.emoji} {type.name}에게 딱 맞는 코스
        </h2>
        <p className="text-[13px] text-ink-muted">동네를 고르면 그 동네 인기 장소로 {type.steps.map((s) => s.label).join(" → ")} 코스를 짜 드려요.</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="test-region" className="sr-only">
          동네 고르기
        </label>
        <select
          id="test-region"
          value={regionValue}
          onChange={(e) => changeRegion(e.target.value)}
          className="h-11 min-w-0 flex-1 rounded-xl bg-surface px-3 text-[15px] font-semibold text-ink outline-none focus:ring-2 focus:ring-brand"
        >
          {REGION_OPTIONS.filter((r) => r.spots.length > 0).map((r) => (
            <optgroup key={r.province.id} label={r.province.name}>
              {r.spots.map((h) => (
                <option key={h.id} value={`${r.province.id}.${h.id}`}>
                  {r.province.name} {h.name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <button
          type="button"
          onClick={() => build(regionValue, course?.stops[0]?.place?.id)}
          disabled={loading}
          className="h-11 shrink-0 rounded-xl bg-surface px-4 text-sm font-bold text-ink-sub transition-colors hover:bg-line-soft disabled:opacity-50"
        >
          🔀 다른 코스
        </button>
      </div>

      {loading && !course && <div className="h-48 animate-pulse rounded-2xl bg-surface" />}
      {error && <p className="text-sm text-danger">{error}</p>}

      {schedule && (
        <ol className={`flex flex-col transition-opacity ${loading ? "opacity-40" : ""}`}>
          {schedule.items.map((item, i) => {
            const alt = item.stop.alternates?.[0];
            const label = labels[i];
            return (
              <li key={item.stop.key} className="flex gap-3">
                <span className="w-12 shrink-0 pt-0.5 text-right text-sm font-extrabold tabular-nums text-ink">{formatClock(item.arrive).text}</span>
                <span className="flex flex-col items-center">
                  <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-brand" />
                  {item.next && <span className="w-px flex-1 bg-line" />}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5 pb-4">
                  {label && <span className="text-xs font-bold text-brand">{label}</span>}
                  <span className="truncate text-[15px] font-bold text-ink">{item.stop.place.name}</span>
                  <span className="truncate text-xs text-ink-muted">{item.stop.place.category.split(" > ").slice(-1)[0]}</span>
                  {alt && <span className="text-xs text-ink-sub">☔ 비 오면 Plan B: {alt.name}</span>}
                  {item.next && (
                    <span className="mt-1.5 w-fit rounded-full bg-surface px-2 py-0.5 text-[11px] font-semibold text-ink-sub">
                      {TRAVEL_LABELS[item.next.mode].icon} {TRAVEL_LABELS[item.next.mode].label} {formatMinutes(item.next.minutes)}
                    </span>
                  )}
                </span>
              </li>
            );
          })}
        </ol>
      )}

      {href && (
        <Link
          href={href}
          onClick={() => logEvent("test_open_course", { type: type.id })}
          className="flex h-12 items-center justify-center rounded-2xl bg-brand text-[15px] font-bold text-white transition-colors hover:bg-brand-strong"
        >
          이 코스 열어서 고치고 친구에게 보내기 →
        </Link>
      )}
    </section>
  );
}
