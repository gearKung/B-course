"use client";

import { useState } from "react";
import { largerThumbnail } from "@/lib/course/photo-url";
import type { PlacePhoto } from "@/lib/course/types";

type Props = {
  photo?: PlacePhoto | null;
  alt: string;
  className?: string;
  /** 사진이 없거나 못 불러왔을 때 가운데 보일 그림 글자 */
  fallback?: string;
  /** 화면 맨 위 표지처럼 바로 보여야 하는 사진이면 true (나머지는 화면에 가까워질 때 불러온다) */
  priority?: boolean;
};

/**
 * 네이버 이미지 검색 사진 (큰 미리보기 → 작은 미리보기 → 그림 글자 순으로 대체).
 * 사진이 없는 곳도 빈칸 대신 부드러운 색 바탕 + 그림 글자로 보여 목록 모양이 흐트러지지 않게 한다
 */
export default function NaverPhoto({ photo, alt, className = "", fallback = "🏕️", priority = false }: Props) {
  const sources = photo ? [largerThumbnail(photo.thumbnail), photo.thumbnail] : [];
  const [index, setIndex] = useState(0);
  const src = sources[index];

  if (!src) {
    return (
      <div role="img" aria-label={alt} className={`flex items-center justify-center bg-gradient-to-br from-brand-soft to-surface text-4xl ${className}`}>
        <span aria-hidden="true">{fallback}</span>
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setIndex((i) => i + 1)}
      className={`bg-surface object-cover ${className}`}
    />
  );
}
