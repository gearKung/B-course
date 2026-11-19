/**
 * 서버가 켜질 때 한 번 실행된다 (Next.js instrumentation).
 * 네이버 검색 사용량 기록 장치를 설치한다 (lib/naver-usage.ts, 결과는 /api/usage).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { installNaverUsageCounter } = await import("./lib/naver-usage");
  await installNaverUsageCounter();
}
