"use client";

import { useState } from "react";
import { getCategory, inferCategoryId } from "@/lib/course/categories";
import type { Place } from "@/lib/course/types";
import { usePlacePhotos } from "@/lib/course/use-place-info";

type Props = {
  place: Place;
  className?: string;
  /** 큰 카드 커버용: 원본 이미지를 쓰고, 외부 사이트에서 막히면 썸네일로 대체 */
  cover?: boolean;
};

/** 목록용 장소 썸네일. 사진이 없으면 업종 이모지 */
export default function PlaceThumb({ place, className = "h-16 w-16 rounded-xl", cover = false }: Props) {
  const { value: photos, loading } = usePlacePhotos(place);
  const [originalFailed, setOriginalFailed] = useState(false);
  const photo = photos?.[0];
  const src = photo && (cover && !originalFailed ? photo.url : photo.thumbnail);
  const emoji = getCategory(inferCategoryId(place.category))?.emoji ?? "📍";

  return (
    <span className={`relative flex shrink-0 items-center justify-center overflow-hidden bg-surface text-2xl ${loading ? "animate-pulse" : ""} ${className}`}>
      {src ? (
        // 외부 이미지 도메인이 제각각이라 next/image 대신 img 사용
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={`${place.name} 사진`}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => cover && setOriginalFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        !loading && <span aria-hidden="true">{emoji}</span>
      )}
    </span>
  );
}
