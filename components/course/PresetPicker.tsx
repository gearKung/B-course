"use client";

import { PRESETS, type CoursePreset } from "@/lib/course/presets";

export default function PresetPicker({ onSelect }: { onSelect: (preset: CoursePreset) => void }) {
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {PRESETS.map((preset) => (
        <button
          key={preset.id}
          type="button"
          onClick={() => onSelect(preset)}
          className="flex items-start gap-3 rounded-xl border border-zinc-200 bg-white p-3 text-left transition-colors hover:border-rose-300 hover:bg-rose-50/50 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-rose-800"
        >
          <span className="text-2xl leading-none">{preset.emoji}</span>
          <span className="flex flex-col gap-0.5">
            <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{preset.title}</span>
            <span className="text-xs leading-5 text-zinc-500 dark:text-zinc-400">{preset.description}</span>
          </span>
        </button>
      ))}
    </div>
  );
}
