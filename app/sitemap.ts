import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

/** 실제 HTML 페이지만 담는다 (RSS는 서치어드바이저/서치 콘솔에 별도로 제출) */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: SITE_URL,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 1,
    },
  ];
}
