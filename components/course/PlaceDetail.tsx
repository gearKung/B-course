"use client";

import { useState } from "react";
import { ChevronLeftIcon } from "@/components/ui/icons";
import { formatDistance, formatTravel } from "@/lib/course/geo";
import { naverPlaceSearchUrl } from "@/lib/course/naver-links";
import type { Place, PlacePhoto } from "@/lib/course/types";
import { usePlacePhotos, usePlaceReviews } from "@/lib/course/use-place-info";

type Props = {
  place: Place;
  used: boolean;
  actionLabel: string;
  onBack: () => void;
  onPick: () => void;
};

/** http·https 주소만 링크로 건다 (외부에서 받은 주소에 "javascript:" 같은 실행 코드가 섞여 와도 누르면 실행되지 않게) */
function safeLink(url: string | undefined) {
  if (!url) return undefined;
  try {
    const { protocol } = new URL(url);
    return protocol === "https:" || protocol === "http:" ? url : undefined;
  } catch {
    return undefined;
  }
}

/** 원본 이미지가 외부 사이트에서 막히면 네이버 썸네일로 대체 */
function Photo({ photo, alt }: { photo: PlacePhoto; alt: string }) {
  const [src, setSrc] = useState(photo.url);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => src !== photo.thumbnail && setSrc(photo.thumbnail)}
      className="h-40 w-56 shrink-0 snap-start rounded-2xl bg-surface object-cover"
    />
  );
}

/** 네이버 지도 장소 카드처럼: 사진 → 기본 정보 → 링크 → 블로그 리뷰 → 담기 */
export default function PlaceDetail({ place, used, actionLabel, onBack, onPick }: Props) {
  const photos = usePlacePhotos(place);
  const reviews = usePlaceReviews(place);
  const categoryLabel = place.category.split(" > ").slice(-1)[0];
  const homepage = safeLink(place.link);

  return (
    <div className="flex flex-col gap-5">
      <button type="button" onClick={onBack} className="-ml-1 flex w-fit items-center gap-1 text-sm font-semibold text-ink-sub hover:text-ink">
        <ChevronLeftIcon className="h-4 w-4" /> 목록으로
      </button>

      <div className="scrollbar-none -mx-5 flex snap-x gap-2 overflow-x-auto scroll-px-5 px-5">
        {photos.loading &&
          Array.from({ length: 3 }, (_, i) => <span key={i} className="h-40 w-56 shrink-0 animate-pulse rounded-2xl bg-surface" />)}
        {photos.value?.map((photo, i) => <Photo key={photo.url} photo={photo} alt={`${place.name} 사진 ${i + 1}`} />)}
        {!photos.loading && !photos.value?.length && (
          <span className="flex h-28 w-full items-center justify-center rounded-2xl bg-surface-soft text-sm text-ink-muted">사진이 없어요</span>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-semibold text-brand">{categoryLabel}</span>
        <h3 className="text-[22px] font-bold leading-snug text-ink">{place.name}</h3>
        <p className="text-sm text-ink-sub">{place.address}</p>
        {place.distance !== undefined && (
          <p className="text-sm text-ink-muted">
            <b className="font-semibold text-brand">{formatDistance(place.distance)}</b> · {formatTravel(place.distance)}
          </p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <a
          href={naverPlaceSearchUrl(place)}
          target="_blank"
          rel="noopener noreferrer"
          className="flex h-11 items-center justify-center rounded-xl bg-naver/10 text-sm font-semibold text-naver hover:bg-naver/15"
        >
          네이버 지도에서 보기
        </a>
        {homepage ? (
          <a
            href={homepage}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-11 items-center justify-center rounded-xl bg-surface text-sm font-semibold text-ink-sub hover:bg-line-soft"
          >
            홈페이지
          </a>
        ) : (
          <span className="flex h-11 items-center justify-center rounded-xl bg-surface-soft text-sm text-ink-muted">홈페이지 없음</span>
        )}
      </div>

      <section className="flex flex-col gap-3">
        <h4 className="text-[15px] font-bold text-ink">블로그 리뷰</h4>
        {reviews.loading && <p className="py-4 text-center text-sm text-ink-muted">리뷰를 불러오는 중...</p>}
        {!reviews.loading && !reviews.value?.length && <p className="py-4 text-center text-sm text-ink-muted">리뷰가 아직 없어요</p>}
        <ul className="flex flex-col divide-y divide-line-soft">
          {reviews.value?.map((review) => (
            <li key={review.url}>
              <a href={safeLink(review.url)} target="_blank" rel="noopener noreferrer" className="flex flex-col gap-1 py-3 hover:opacity-80">
                <span className="line-clamp-1 text-sm font-semibold text-ink">{review.title}</span>
                <span className="line-clamp-2 text-[13px] leading-5 text-ink-sub">{review.snippet}</span>
                <span className="text-xs text-ink-muted">
                  {review.author} · {review.date}
                </span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      <button
        type="button"
        disabled={used}
        onClick={onPick}
        className="sticky bottom-0 h-14 rounded-2xl bg-brand text-base font-bold text-white shadow-card-hover transition-colors hover:bg-brand-strong disabled:bg-surface disabled:text-ink-muted"
      >
        {used ? "이미 코스에 담겼어요" : actionLabel}
      </button>
    </div>
  );
}
