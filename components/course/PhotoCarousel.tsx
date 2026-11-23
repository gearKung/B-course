"use client";

import { useRef, useState } from "react";
import { logEvent } from "@/lib/analytics";
import { getCategory, inferCategoryId } from "@/lib/course/categories";
import { largerThumbnail } from "@/lib/course/photo-url";
import type { Place } from "@/lib/course/types";
import { usePlacePhotos } from "@/lib/course/use-place-info";

type Props = {
  place: Place;
  className?: string;
  /** 사진을 누르면 (상세 보기 등) */
  onOpen?: () => void;
};

const Chevron = ({ dir }: { dir: "left" | "right" }) => (
  <svg
    viewBox="0 0 24 24"
    aria-hidden="true"
    className="h-4 w-4"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d={dir === "left" ? "M15 18l-6-6 6-6" : "M9 6l6 6-6 6"} />
  </svg>
);

/**
 * 카드용 사진 넘겨 보기. 휴대폰은 옆으로 밀고, 컴퓨터는 마우스를 올리면 나오는 화살표로 넘긴다.
 * 첫 장이 마음에 안 들어도 같은 카드에서 다른 사진(최대 6장, 이미 받아 둔 것)을 볼 수 있다.
 */
export default function PhotoCarousel({
  place,
  className = "",
  onOpen,
}: Props) {
  const { value: photos, loading } = usePlacePhotos(place);
  const [index, setIndex] = useState(0);
  // 원본 주소가 막히면(외부 사이트) 썸네일로 바꾼다
  const [fallback, setFallback] = useState<Set<number>>(() => new Set());
  const scroller = useRef<HTMLDivElement>(null);
  const swiped = useRef(false);
  // 처음엔 첫 장만 받는다 (카드 8개 × 6장을 한꺼번에 받으면 화면이 느려진다).
  // 마우스를 올리거나 손가락을 대면 그때부터 지금 장 + 다음 장까지 받는다
  const [active, setActive] = useState(false);
  const shouldLoad = (i: number) => i === 0 || (active && i <= index + 1);
  const list = photos ?? [];
  const emoji = getCategory(inferCategoryId(place.category))?.emoji ?? "📍";

  function onScroll() {
    const el = scroller.current;
    if (!el || el.clientWidth === 0) return;
    const next = Math.round(el.scrollLeft / el.clientWidth);
    if (next !== index) {
      setIndex(next);
      if (!swiped.current) {
        swiped.current = true;
        logEvent("photo_swipe");
      }
    }
  }

  function go(next: number) {
    const el = scroller.current;
    if (!el) return;
    el.scrollTo({
      left: Math.max(0, Math.min(next, list.length - 1)) * el.clientWidth,
      behavior: "smooth",
    });
  }

  return (
    <div
      onPointerEnter={() => setActive(true)}
      onTouchStart={() => setActive(true)}
      onFocus={() => setActive(true)}
      className={`group/photo relative overflow-hidden bg-surface ${loading ? "animate-pulse" : ""} ${className}`}
    >
      {list.length === 0 ? (
        !loading && (
          <button
            type="button"
            tabIndex={-1}
            aria-hidden="true"
            onClick={onOpen}
            className="flex h-full w-full items-center justify-center text-2xl"
          >
            {emoji}
          </button>
        )
      ) : (
        <>
          <div
            ref={scroller}
            onScroll={onScroll}
            className="scrollbar-none flex h-full w-full snap-x snap-mandatory overflow-x-auto"
          >
            {list.map((photo, i) =>
              !shouldLoad(i) ? (
                <span
                  key={photo.url}
                  className="h-full w-full shrink-0 snap-center bg-surface"
                />
              ) : (
                // 외부 이미지 도메인이 제각각이라 next/image 대신 img 사용
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={photo.url}
                  // 원본(photo.url)은 한 장에 수 MB까지 가서(홈 첫 화면 사진 8장이 14MB) 카드 크기에 맞는 큰 미리보기(712px)를 쓴다.
                  // 못 불러오면 작은 미리보기로. 원본은 사진을 눌러 크게 볼 때만 (PlaceDetail)
                  src={fallback.has(i) ? photo.thumbnail : largerThumbnail(photo.thumbnail)}
                  alt={i === 0 ? `${place.name} 사진` : ""}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  onError={() =>
                    !fallback.has(i) &&
                    setFallback((prev) => new Set(prev).add(i))
                  }
                  onClick={onOpen}
                  className="h-full w-full shrink-0 cursor-pointer snap-center object-cover"
                />
              ),
            )}
          </div>

          {list.length > 1 && (
            <>
              {/* 화살표: 마우스를 올렸을 때만 (휴대폰은 밀어서 넘긴다) */}
              {index > 0 && (
                <button
                  type="button"
                  onClick={() => go(index - 1)}
                  aria-label="이전 사진"
                  className="absolute left-1.5 top-1/2 hidden h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-ink shadow-sm transition-opacity hover:bg-white md:flex md:opacity-0 md:group-hover/photo:opacity-100"
                >
                  <Chevron dir="left" />
                </button>
              )}
              {index < list.length - 1 && (
                <button
                  type="button"
                  onClick={() => go(index + 1)}
                  aria-label="다음 사진"
                  className="absolute right-1.5 top-1/2 hidden h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-ink shadow-sm transition-opacity hover:bg-white md:flex md:opacity-0 md:group-hover/photo:opacity-100"
                >
                  <Chevron dir="right" />
                </button>
              )}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-2 left-1/2 flex -translate-x-1/2 gap-1"
              >
                {list.map((photo, i) => (
                  <span
                    key={photo.url}
                    className={`h-1.5 rounded-full transition-all ${i === index ? "w-3 bg-white" : "w-1.5 bg-white/60"}`}
                  />
                ))}
              </span>
              <span className="sr-only" aria-live="polite">
                사진 {index + 1} / {list.length}
              </span>
            </>
          )}
        </>
      )}
    </div>
  );
}
