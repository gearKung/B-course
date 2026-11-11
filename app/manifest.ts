import type { MetadataRoute } from "next";
import { SITE_NAME } from "@/lib/site";

/**
 * 휴대폰 "홈 화면에 추가"용 앱 정보. 설치하면 주소창 없이 앱처럼 열린다.
 * 아이콘은 public/logo.png 로 만든 것 (icon-maskable: 안드로이드가 동그라미 등으로 잘라도 로고가 잘리지 않게 여백을 둔 판)
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${SITE_NAME} · 데이트 코스 짜기`,
    short_name: SITE_NAME,
    description: "가고 싶은 곳 하나만 정하면 근처 맛집·카페로 코스와 시간표를 짜 주고, 링크 하나로 일행에게 공유해요.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    lang: "ko",
    background_color: "#f2f4f6",
    theme_color: "#ffffff",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "중간 지점 찾기", url: "/midpoint" },
      { name: "글램핑 1박 2일", url: "/glamping" },
    ],
  };
}
