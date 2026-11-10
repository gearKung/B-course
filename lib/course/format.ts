/**
 * 최근 한 달 후기 수 표시: 100개 미만은 그대로, 그 이상은 어림값이라 백 단위로 "300개+".
 * (100개가 넘으면 최신 글 100개가 걸친 기간으로 추정한 값이다 — lib/naver-local.ts recentMentions)
 */
export function formatRecentPosts(count: number) {
  return count >= 100 ? `${Math.floor(count / 100) * 100}개+` : `${count}개`;
}
