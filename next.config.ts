import type { NextConfig } from "next";

/**
 * 모든 페이지에 붙이는 브라우저 보호 설정.
 * - 다른 사이트가 우리 화면을 액자(iframe)처럼 몰래 끼워 넣지 못하게 (클릭 유도 공격 방지)
 * - 파일 종류를 브라우저가 멋대로 추측해 실행하지 않게
 * - 다른 사이트로 이동할 때 주소 전체(공유 코스 내용 ?c=)가 넘어가지 않게
 * - 쓰지 않는 카메라·마이크·결제 기능은 막기 (광고에 필요한 기능은 건드리지 않음)
 * 스크립트 출처 제한(CSP 전체)은 애드센스·네이버 지도·카카오가 불러오는 주소가 많아 깨질 위험이 커서
 * 액자 금지(frame-ancestors)만 건다.
 */
const SECURITY_HEADERS = [
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), payment=(), usb=(), geolocation=(self)" },
];

const nextConfig: NextConfig = {
  // 응답에 "Next.js로 만든 사이트" 표시를 붙이지 않는다 (공격자에게 주는 힌트 줄이기)
  poweredByHeader: false,
  // 크리스마스·지역 페이지는 배포 때 네이버 검색을 수십 번 불러서 기본 60초를 넘길 수 있다
  staticPageGenerationTimeout: 180,
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
};

export default nextConfig;
