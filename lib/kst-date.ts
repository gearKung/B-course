/** 한국 시간 기준 달 (1~12). 서버(Vercel)는 세계 표준시라 한국 시간(+9시간)으로 바꿔 본다 */
export function kstMonth(now = new Date()) {
  return new Date(now.getTime() + 9 * 3600_000).getUTCMonth() + 1;
}

/** 11~2월: 겨울. "겨울 데이트", "실내 데이트", "겨울 글램핑" 검색이 느는 때라 문구를 겨울에 맞춘다 */
export function isWinter(now = new Date()) {
  const month = kstMonth(now);
  return month >= 11 || month <= 2;
}
