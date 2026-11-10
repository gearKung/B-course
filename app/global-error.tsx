"use client";

/**
 * 사이트 전체 틀(layout)까지 깨졌을 때의 마지막 화면. 이때는 사이트 스타일이 안 불러와지므로
 * html·body와 모양을 직접 넣는다.
 */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="ko">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#f2f4f6",
          color: "#191f28",
          fontFamily: "Pretendard, -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif",
          wordBreak: "keep-all",
        }}
      >
        <title>잠시 후 다시 시도해 주세요 | B - Course</title>
        <main style={{ maxWidth: 480, padding: 24, textAlign: "center" }}>
          <p style={{ fontSize: 15, fontWeight: 800, color: "#3182f6", margin: 0 }}>B - Course</p>
          <h1 style={{ fontSize: 26, margin: "12px 0" }}>잠깐 문제가 생겼어요</h1>
          <p style={{ fontSize: 15, lineHeight: 1.7, color: "#4e5968", margin: "0 0 20px" }}>
            사이트를 불러오는 중에 오류가 났어요. 잠시 후 다시 시도해 주세요. 만들던 코스는 이 브라우저에 저장돼 있어요.
          </p>
          <button
            type="button"
            onClick={() => retry()}
            style={{ height: 48, padding: "0 24px", border: 0, borderRadius: 16, background: "#3182f6", color: "#fff", fontSize: 15, fontWeight: 700, cursor: "pointer" }}
          >
            다시 시도
          </button>
          {/* 전체 틀이 깨진 상태라 next/link 대신 일반 링크로 새로 불러온다 */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/" style={{ display: "block", marginTop: 16, fontSize: 14, color: "#4e5968" }}>
            홈으로
          </a>
        </main>
      </body>
    </html>
  );
}
