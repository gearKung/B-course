export const SITE_NAME = "bcourse";
export const SITE_TITLE = "bcourse | 연말 약속, 코스까지 순식간에";
export const SITE_DESCRIPTION =
  "가고 싶은 장소 하나만 정하면 앞뒤 코스를 주변에서 골라 완성하고, 링크로 공유하는 약속 코스 빌더";

/** 배포 도메인. NEXT_PUBLIC_SITE_URL(예: https://bcourse.kr) > Vercel 프로덕션 도메인 > 로컬 */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000")
).replace(/\/+$/, "");
