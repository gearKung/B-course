"use client";

import { useRef, useState } from "react";
import NaverPhoto from "@/components/ui/NaverPhoto";
import { getCategory } from "@/lib/course/categories";
import type { Place } from "@/lib/course/types";
import { usePlacePhotos } from "@/lib/course/use-place-info";
import { shrinkImage, ShrinkError } from "@/lib/shrink-image";

export type CoverChoice = { kind: "place"; placeId: string } | { kind: "upload"; preview: string; data: string };

const tile = "relative flex h-[84px] w-[84px] shrink-0 overflow-hidden rounded-xl transition-shadow";
const selectedRing = "ring-[3px] ring-brand ring-offset-2";

function Check() {
  return (
    <span aria-hidden="true" className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-brand text-[11px] font-bold text-white shadow">
      ✓
    </span>
  );
}

/** 장소 사진 한 칸 (그 장소 사진을 찾아 보여 준다. 못 찾으면 업종 그림) */
function PlaceTile({ place, categoryId, selected, onPick }: { place: Place; categoryId: string | null; selected: boolean; onPick: () => void }) {
  const { value: photos, loading } = usePlacePhotos(place);
  const emoji = getCategory(categoryId)?.emoji ?? "📍";
  return (
    <button type="button" onClick={onPick} aria-pressed={selected} className="flex w-[84px] shrink-0 flex-col gap-1 text-left">
      <span className={`${tile} ${selected ? selectedRing : ""} ${loading ? "animate-pulse bg-surface" : ""}`}>
        {!loading && <NaverPhoto photo={photos?.[0] ?? null} alt={place.name} fallback={emoji} className="h-full w-full text-2xl" />}
        {selected && <Check />}
      </span>
      <span className={`truncate text-[11px] ${selected ? "font-bold text-brand-strong" : "text-ink-sub"}`}>{place.name}</span>
    </button>
  );
}

/**
 * 대표 사진 고르기: 직접 올리기(브라우저에서 줄여서) 또는 코스 장소 사진 중 하나.
 * 장소 사진은 고르기 창에서 찾은 것과 같은 검색 결과를 서버도 써서 같은 사진이 대표가 된다
 */
export default function CoverPicker({
  places,
  value,
  onChange,
}: {
  places: { place: Place; categoryId: string | null }[];
  value: CoverChoice | null;
  onChange: (choice: CoverChoice) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const upload = value?.kind === "upload" ? value : null;

  async function pickFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const { dataUrl, base64 } = await shrinkImage(file);
      onChange({ kind: "upload", preview: dataUrl, data: base64 });
    } catch (err) {
      setError(err instanceof ShrinkError ? err.message : "사진을 읽지 못했어요. 다른 사진을 골라 주세요");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="scrollbar-none -mx-5 flex gap-2.5 overflow-x-auto px-5 pb-1 pt-1 md:-mx-6 md:px-6">
        <div className="flex w-[84px] shrink-0 flex-col gap-1">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            aria-pressed={Boolean(upload)}
            className={`${tile} items-center justify-center ${upload ? selectedRing : "border-2 border-dashed border-line bg-surface-soft hover:border-brand"}`}
          >
            {upload ? (
              // 브라우저에서 줄인 사진 미리보기 (data: 주소라 next/image를 쓰지 않는다)
              // eslint-disable-next-line @next/next/no-img-element
              <img src={upload.preview} alt="직접 올린 대표 사진" className="h-full w-full object-cover" />
            ) : (
              <span className="flex flex-col items-center gap-0.5 text-ink-muted">
                <span className="text-xl leading-none">{busy ? "…" : "＋"}</span>
                <span className="text-[11px] font-bold">{busy ? "줄이는 중" : "내 사진"}</span>
              </span>
            )}
            {upload && <Check />}
          </button>
          <span className={`truncate text-[11px] ${upload ? "font-bold text-brand-strong" : "text-ink-sub"}`}>{upload ? "직접 올린 사진" : "사진 올리기"}</span>
        </div>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void pickFile(e.target.files?.[0])} />
        {places.map(({ place, categoryId }) => (
          <PlaceTile
            key={place.id}
            place={place}
            categoryId={categoryId}
            selected={value?.kind === "place" && value.placeId === place.id}
            onPick={() => onChange({ kind: "place", placeId: place.id })}
          />
        ))}
      </div>
      {error && (
        <p role="alert" className="text-[13px] font-semibold text-danger">
          {error}
        </p>
      )}
      {upload && (
        <button type="button" onClick={() => places[0] && onChange({ kind: "place", placeId: places[0].place.id })} className="w-fit text-[13px] font-medium text-ink-muted hover:text-ink-sub">
          직접 올린 사진 빼기
        </button>
      )}
    </div>
  );
}
