import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import Footer from "@/components/Footer";
import Header from "@/components/Header";
import { ogImage, SITE_DESCRIPTION, SITE_KEYWORDS, SITE_NAME, SITE_TITLE, SITE_URL } from "@/lib/site";

/** 링크 미리보기 기본 이미지 (app/og/route.tsx) */
const OG_IMAGE = ogImage();
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: SITE_NAME,
  title: { default: SITE_TITLE, template: `%s | ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  keywords: SITE_KEYWORDS,
  alternates: {
    canonical: "/",
    types: { "application/rss+xml": [{ url: "/rss.xml", title: SITE_TITLE }] },
  },
  openGraph: {
    type: "website",
    locale: "ko_KR",
    siteName: SITE_NAME,
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    url: "/",
    images: [OG_IMAGE],
  },
  twitter: { card: "summary_large_image", title: SITE_TITLE, description: SITE_DESCRIPTION, images: [OG_IMAGE.url] },
  verification: {
    other: {
      "naver-site-verification": "39dbc00bee80455d871672d9287d49b6a669f453",
    },
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full antialiased">
      <head>
        {/* 글꼴 파일(app/fonts/pretendard.css)을 받는 곳에 미리 연결해 두어 글꼴이 빨리 도착하게 */}
        <link rel="preconnect" href="https://cdn.jsdelivr.net" crossOrigin="anonymous" />
        {/* Google AdSense */}
        <script
          async
          src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-1238689707570494"
          crossOrigin="anonymous"
        />
      </head>
      <body className="flex min-h-full flex-col bg-surface text-ink">
        <Header />
        {children}
        <Footer />
        {/* 방문자 분석 (Vercel 대시보드 → Analytics에서 켜야 집계된다. 개발 중엔 보내지 않음) */}
        <Analytics />
      </body>
    </html>
  );
}
