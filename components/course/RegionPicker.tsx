"use client";

import { PROVINCES } from "@/lib/course/regions";
import type { RegionSelection } from "@/lib/course/types";

type Props = {
  value: RegionSelection;
  onChange: (region: RegionSelection) => void;
};

/** 1단계 광역시/도 → 2단계 핫스팟/권역 */
export default function RegionPicker({ value, onChange }: Props) {
  const province = PROVINCES.find((p) => p.id === value.provinceId) ?? PROVINCES[0];

  return (
    <div className="flex flex-col gap-3">
      {/* 모바일은 가로 스크롤, 데스크톱은 줄바꿈 */}
      <div className="scrollbar-none -mx-5 flex gap-2 overflow-x-auto px-5 md:mx-0 md:flex-wrap md:overflow-visible md:px-0">
        {PROVINCES.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onChange({ provinceId: p.id, hotspotId: null })}
            className={`h-10 shrink-0 rounded-full px-4 text-sm font-semibold transition-colors ${
              p.id === province.id ? "bg-ink text-white" : "bg-surface text-ink-sub hover:bg-line-soft"
            }`}
          >
            {p.name}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {province.hotspots.map((h) => {
          const active = h.id === value.hotspotId;
          return (
            <button
              key={h.id}
              type="button"
              onClick={() => onChange({ provinceId: province.id, hotspotId: active ? null : h.id })}
              className={`h-8 rounded-xl border px-3 text-[13px] font-medium transition-colors ${
                active ? "border-brand bg-brand-soft text-brand" : "border-line-soft bg-white text-ink-sub hover:border-line"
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
