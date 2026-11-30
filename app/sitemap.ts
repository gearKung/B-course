import type { MetadataRoute } from "next";
import { PROVINCES } from "@/lib/course/regions";
import { DATE_TYPES } from "@/lib/date-test";
import { GLAMPING_AREAS } from "@/lib/glamping";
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
  // 글램핑 1박 2일 가이드
  const glamping: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/glamping`, lastModified: now, changeFrequency: "weekly" as const, priority: 0.8 },
    ...GLAMPING_AREAS.map((a) => ({ url: `${SITE_URL}/glamping/${a.id}`, lastModified: now, changeFrequency: "daily" as const, priority: 0.8 })),
  ];
  // 소개·정책 페이지 (애드센스 심사에서 확인하는 페이지)
  const info: MetadataRoute.Sitemap = ["/about", "/privacy", "/terms"].map((path) => ({
    url: `${SITE_URL}${path}`,
    lastModified: now,
    changeFrequency: "yearly" as const,
    priority: 0.3,
  }));
  const tools: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/courses`, lastModified: now, changeFrequency: "hourly" as const, priority: 0.9 },
    { url: `${SITE_URL}/midpoint`, lastModified: now, changeFrequency: "monthly" as const, priority: 0.8 },
    // 데이트 유형 테스트 + 결과 8개 (결과 페이지마다 유형 설명·코스가 있어 검색에도 걸린다)
    { url: `${SITE_URL}/test`, lastModified: now, changeFrequency: "weekly" as const, priority: 0.9 },
    ...DATE_TYPES.map((t) => ({ url: `${SITE_URL}/test/${t.id}`, lastModified: now, changeFrequency: "monthly" as const, priority: 0.6 })),
    // 시즌 페이지: 명소가 매일 갱신된다
    { url: `${SITE_URL}/christmas`, lastModified: now, changeFrequency: "daily" as const, priority: 0.9 },
    { url: `${SITE_URL}/yearend`, lastModified: now, changeFrequency: "daily" as const, priority: 0.9 },
  ];
  return [{ url: SITE_URL, lastModified: now, changeFrequency: "weekly", priority: 1 }, ...tools, ...glamping, ...areas, ...info];
}
