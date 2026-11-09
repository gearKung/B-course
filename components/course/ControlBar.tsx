"use client";

import { useState } from "react";
import RegionPicker from "@/components/course/RegionPicker";
import Sheet from "@/components/ui/Sheet";
import { resolveRegionCenter, PROVINCES } from "@/lib/course/regions";
import type { RegionSelection, TravelPref } from "@/lib/course/types";

type Props = {
  region: RegionSelection;
  onRegionChange: (region: RegionSelection) => void;
  startTime: string | null;
  onStartTimeChange: (time: string | null) => void;
  travelPref: TravelPref;
  onTravelPrefChange: (pref: TravelPref) => void;
  /** "3곳 · 총 5.4km · 14:00~18:29" (코스가 있을 때) */
  summary: string | null;
  savedCount: number;
  onOpenSaved: () => void;
  /** 저장 버튼: 없으면(빈 코스) 숨김 */
  save: { label: string; disabled: boolean; onClick: () => void } | null;
  onReset: (() => void) | null;
};

const QUICK_TIMES = ["10:00", "11:00", "12:00", "14:00", "17:00", "18:00", "19:00"];

const PREFS: { id: TravelPref; label: string }[] = [
  { id: "transit", label: "대중교통" },
  { id: "car", label: "자차" },
];

const Chevron = () => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0 fill-none stroke-ink-muted stroke-2">
    <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const pill =
  "flex h-10 min-w-0 items-center gap-1.5 rounded-xl bg-surface px-3.5 text-sm font-bold text-ink transition-colors hover:bg-line-soft";

/** 코스 위 한 줄 설정: 지역 · 시작 시각 · 이동 수단 · 저장/초기화 */
export default function ControlBar({
  region,
  onRegionChange,
  startTime,
  onStartTimeChange,
  travelPref,
  onTravelPrefChange,
  summary,
  savedCount,
  onOpenSaved,
  save,
  onReset,
}: Props) {
  const [open, setOpen] = useState<"region" | "time" | null>(null);
  const province = PROVINCES.find((p) => p.id === region.provinceId) ?? PROVINCES[0];
  const center = resolveRegionCenter(region.provinceId, region.hotspotId);
  const regionLabel = region.hotspotId ? `${province.name} · ${center.name}` : `${province.name} 전체`;

  return (
    <div className="flex flex-col gap-2 rounded-card bg-white p-3 shadow-card sm:flex-row sm:flex-wrap sm:items-center">
      <button type="button" onClick={() => setOpen("region")} className={`${pill} justify-between sm:justify-start`} aria-label={`지역 바꾸기: ${regionLabel}`}>
        <span className="flex min-w-0 items-center gap-1.5">
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0 fill-none stroke-brand stroke-2">
            <path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="12" cy="10" r="2.5" />
          </svg>
          <span className="truncate">{regionLabel}</span>
        </span>
        <Chevron />
      </button>

      <div className="flex items-center gap-2">
        <button type="button" onClick={() => setOpen("time")} className={pill} aria-label="시작 시각 정하기">
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0 fill-none stroke-brand stroke-2">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {startTime ? `시작 ${startTime}` : "시작 시각"}
          <Chevron />
        </button>
        <div role="radiogroup" aria-label="이동 수단" className="flex rounded-xl bg-surface p-1">
          {PREFS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={travelPref === p.id}
              onClick={() => onTravelPrefChange(p.id)}
              className={`h-8 rounded-lg px-3 text-[13px] font-bold transition-all ${
                travelPref === p.id ? "bg-white text-ink shadow-sm" : "text-ink-muted hover:text-ink-sub"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 sm:ml-auto">
        {summary && <span className="text-[13px] font-medium text-ink-sub">{summary}</span>}
        <span className="ml-auto flex items-center gap-1 sm:ml-0">
          {savedCount > 0 && (
            <button type="button" onClick={onOpenSaved} className="h-9 rounded-full px-3 text-[13px] font-semibold text-ink-sub hover:bg-surface">
              내 코스 {savedCount}
            </button>
          )}
          {save && (
            <button
              type="button"
              onClick={save.onClick}
              disabled={save.disabled}
              className="h-9 rounded-full bg-brand-soft px-3.5 text-[13px] font-bold text-brand-strong transition-colors hover:bg-brand hover:text-white disabled:bg-transparent disabled:text-ink-muted"
            >
              {save.label}
            </button>
          )}
          {onReset && (
            <button type="button" onClick={onReset} className="h-9 rounded-full px-2.5 text-[13px] font-medium text-ink-muted hover:text-ink-sub">
              초기화
            </button>
          )}
        </span>
      </div>

      {open === "region" && (
        <Sheet title="어디서 만나요?" onClose={() => setOpen(null)}>
          <RegionPicker value={region} onChange={onRegionChange} />
          <button
            type="button"
            onClick={() => setOpen(null)}
            className="mt-6 h-12 w-full rounded-2xl bg-brand text-[15px] font-bold text-white transition-colors hover:bg-brand-strong"
          >
            {regionLabel}(으)로 정하기
          </button>
        </Sheet>
      )}

      {open === "time" && (
        <Sheet title="몇 시에 만나요?" onClose={() => setOpen(null)}>
          <p className="mb-4 text-sm text-ink-sub">시작 시각을 정하면 장소마다 머무는 시간과 이동 시간을 더해 시간표를 짜 드려요.</p>
          <div className="flex flex-wrap gap-2">
            {QUICK_TIMES.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  onStartTimeChange(t);
                  setOpen(null);
                }}
                className={`h-10 rounded-full px-4 text-sm font-bold transition-colors ${
                  t === startTime ? "bg-ink text-white" : "bg-surface text-ink-sub hover:bg-brand-soft hover:text-brand"
                }`}
              >
                {t}
              </button>
            ))}
          </div>
          <label className="mt-4 flex items-center gap-3 text-sm font-semibold text-ink-sub">
            직접 입력
            <input
              type="time"
              defaultValue={startTime ?? ""}
              onChange={(e) => e.target.value && onStartTimeChange(e.target.value)}
              className="h-10 rounded-xl bg-surface px-3 text-[15px] font-bold text-ink outline-none ring-brand focus:ring-2"
            />
          </label>
          {startTime && (
            <button
              type="button"
              onClick={() => {
                onStartTimeChange(null);
                setOpen(null);
              }}
              className="mt-6 text-sm font-medium text-ink-muted hover:text-ink-sub"
            >
              시작 시각 지우기 (순서만 보기)
            </button>
          )}
        </Sheet>
      )}
    </div>
  );
}
