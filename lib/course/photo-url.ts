/**
 * 네이버 이미지 검색의 미리보기 주소(search.pstatic.net/…&type=b150)는 크기 값만 바꾸면 더 큰 사진을 준다.
 *   b150 → 가로 약 270px (흐릿함), b400 → 약 710×400 (카드·표지에 충분)
 * 원본 주소는 http이거나 다른 사이트 사진 퍼가기 차단에 걸리는 일이 많아서, 늘 https인 네이버 미리보기 주소를 키워 쓴다
 */
export function largerThumbnail(thumbnail: string, type = "b400") {
  try {
    const url = new URL(thumbnail);
    if (!url.hostname.endsWith("pstatic.net")) return thumbnail;
    url.searchParams.set("type", type);
    return url.toString();
  } catch {
    return thumbnail;
  }
}
