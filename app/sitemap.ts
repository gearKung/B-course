import type { MetadataRoute } from "next";
import { PROVINCES } from "@/lib/course/regions";
import { SITE_URL } from "@/lib/site";

/** 실제 HTML 페이지만 담는다 (RSS는 서치어드바이저/서치 콘솔에 별도로 제출) */
export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  // 지역 가이드: 시·도 + 세부 지역. 장소 순위가 하루 단위로 갱신된다
  const areas: MetadataRoute.Sitemap = PROVINCES.flatMap((province) => [
    { url: `${SITE_URL}/area/${province.id}`, lastModified: now, changeFrequency: "daily" as const, priority: 0.8 },
    ...province.hotspots.map((hotspot) => ({
      url: `${SITE_URL}/area/${province.id}/${hotspot.id}`,
      lastModified: now,
      changeFrequency: "daily" as const,
      priority: 0.7,
    })),
  ]);
  return [{ url: SITE_URL, lastModified: now, changeFrequency: "weekly", priority: 1 }, ...areas];
}
