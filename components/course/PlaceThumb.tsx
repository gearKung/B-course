"use client";

import { getCategory, inferCategoryId } from "@/lib/course/categories";
import type { Place } from "@/lib/course/types";
import { usePlacePhotos } from "@/lib/course/use-place-info";

/** 목록용 장소 썸네일. 사진이 없으면 업종 이모지 */
export default function PlaceThumb({ place, className = "h-16 w-16" }: { place: Place; className?: string }) {
  const { value: photos, loading } = usePlacePhotos(place);
  const src = photos?.[0]?.thumbnail;
  const emoji = getCategory(inferCategoryId(place.category))?.emoji ?? "📍";

  return (
    <span className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-surface text-2xl ${loading ? "animate-pulse" : ""} ${className}`}>
      {src ? (
        // 외부 이미지 도메인이 제각각이라 next/image 대신 img 사용
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
      ) : (
        !loading && <span aria-hidden="true">{emoji}</span>
      )}
    </span>
  );
}
