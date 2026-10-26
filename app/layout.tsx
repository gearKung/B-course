import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "bcourse | 연말 약속, 코스까지 순식간에",
  description: "가고 싶은 장소 하나만 정하면 앞뒤 코스를 주변에서 골라 완성하고, 링크로 공유하는 약속 코스 빌더",
  verification: {
    other: {
      "naver-site-verification": "39dbc00bee80455d871672d9287d49b6a669f453",
    },
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ko"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
