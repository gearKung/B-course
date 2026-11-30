"use client";

import { PRESETS, type CoursePreset } from "@/lib/course/presets";
import { sectionDesc } from "@/components/ui/toss";

export default function PresetPicker({ onSelect }: { onSelect: (preset: CoursePreset) => void }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {PRESETS.map((preset) => (
        <button
          key={preset.id}
          type="button"
          onClick={() => onSelect(preset)}
          className="flex items-start gap-4 rounded-2xl bg-surface-soft p-4 text-left transition-all duration-200 hover:-translate-y-0.5 hover:bg-white hover:shadow-card-hover"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white text-2xl shadow-card">{preset.emoji}</span>
          <span className="flex flex-col gap-1">
            <span className="text-[15px] font-bold text-ink">{preset.title}</span>
            <span className={sectionDesc}>{preset.description}</span>
          </span>
        </button>
      ))}
    </div>
  );
}
