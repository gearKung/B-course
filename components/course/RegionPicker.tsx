"use client";

import { chip } from "@/components/ui/toss";
import { PROVINCES, randomHotspot } from "@/lib/course/regions";
import type { RegionSelection } from "@/lib/course/types";

type Props = {
  value: RegionSelection;
  onChange: (region: RegionSelection) => void;
};

/**
 * 1단계 시·도 → 2단계 동네. 동네까지 꼭 골라야 한다 ("서울 전체"처럼 넓으면 코스 장소끼리 너무 멀어진다).
 * 고르기 어려우면 "아무 데나"로 그 시·도의 동네 하나를 무작위로 고른다
 */
export default function RegionPicker({ value, onChange }: Props) {
  const province = PROVINCES.find((p) => p.id === value.provinceId) ?? PROVINCES[0];

  return (
    <div className="flex flex-col gap-4">
      {/* 휴대폰은 가로 스크롤, 컴퓨터는 줄바꿈 */}
      <div className="scrollbar-none -mx-5 flex gap-2 overflow-x-auto px-5 md:mx-0 md:flex-wrap md:overflow-visible md:px-0">
        {PROVINCES.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={p.id === province.id}
            // 시·도를 바꾸면 동네는 다시 고른다
            onClick={() => p.id !== province.id && onChange({ provinceId: p.id, hotspotId: null })}
            className={chip(p.id === province.id)}
          >
            {p.name}
          </button>
        ))}
      </div>

      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] font-semibold text-ink-sub">{province.name}에서 만날 동네</p>
        <button
          type="button"
          onClick={() => onChange(randomHotspot(province.id, value.hotspotId))}
          className="inline-flex h-8 items-center gap-1 rounded-full bg-brand-soft px-3 text-[13px] font-bold text-brand-strong transition-colors hover:bg-[#d6e9ff]"
        >
          🎲 아무 데나 골라 줘
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {province.hotspots.map((h) => {
          const active = h.id === value.hotspotId;
          return (
            <button
              key={h.id}
              type="button"
              aria-pressed={active}
              onClick={() => onChange({ provinceId: province.id, hotspotId: h.id })}
              className={`flex h-11 items-center justify-center rounded-xl px-2 text-sm font-semibold transition-colors ${
                active ? "bg-brand text-white" : "bg-surface-soft text-ink-sub ring-1 ring-inset ring-line-soft hover:bg-surface"
              }`}
            >
              {h.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}
