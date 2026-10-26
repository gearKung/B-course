"use client";

import { PROVINCES } from "@/lib/course/regions";
import type { RegionSelection } from "@/lib/course/types";

type Props = {
  value: RegionSelection;
  onChange: (region: RegionSelection) => void;
};

const chip = (active: boolean) =>
  `shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
    active
      ? "border-rose-500 bg-rose-500 text-white"
      : "border-zinc-300 text-zinc-600 hover:border-rose-300 dark:border-zinc-700 dark:text-zinc-300"
  }`;

/** 1단계 광역시/도 → 2단계 핫스팟/권역 */
export default function RegionPicker({ value, onChange }: Props) {
  const province = PROVINCES.find((p) => p.id === value.provinceId) ?? PROVINCES[0];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2 overflow-x-auto pb-1">
        {PROVINCES.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onChange({ provinceId: p.id, hotspotId: null })}
            className={chip(p.id === province.id)}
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
              className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                active
                  ? "border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-900"
                  : "border-zinc-200 text-zinc-500 hover:border-zinc-400 dark:border-zinc-700 dark:text-zinc-400"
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
