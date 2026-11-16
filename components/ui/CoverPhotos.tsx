import NaverPhoto from "@/components/ui/NaverPhoto";
import type { PlacePhoto } from "@/lib/course/types";

/** 페이지 맨 위 표지: 큰 사진 1장 + 작은 사진 2장 (글램핑·크리스마스 페이지) */
export default function CoverPhotos({ photos, alt }: { photos: PlacePhoto[]; alt: string }) {
  if (photos.length === 0) return null;
  const [main, ...rest] = photos;
  return (
    <div className={`grid h-52 gap-2 sm:h-80 ${rest.length ? "grid-cols-3 grid-rows-2" : "grid-cols-1"}`}>
      <NaverPhoto photo={main} alt={alt} priority className={`h-full w-full rounded-2xl ${rest.length ? "col-span-2 row-span-2" : ""}`} />
      {rest.map((p, i) => (
        <NaverPhoto
          key={p.thumbnail}
          photo={p}
          alt={`${alt} ${i + 2}`}
          priority
          className={`h-full w-full rounded-2xl ${rest.length === 1 ? "row-span-2" : ""}`}
        />
      ))}
    </div>
  );
}
