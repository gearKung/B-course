/**
 * 카카오톡 공유 (Kakao JavaScript SDK v2).
 * NEXT_PUBLIC_KAKAO_JS_KEY가 있을 때만 동작하며, 카카오 디벨로퍼스 앱의 [플랫폼 > Web]에
 * 사이트 도메인(https://www.bcourse.co.kr, http://localhost:3000)이 등록돼 있어야 한다.
 */
const SDK_URL = "https://t1.kakaocdn.net/kakao_js_sdk/2.7.6/kakao.min.js";
const SDK_INTEGRITY = "sha384-WAtVcQYcmTO/N+C1N+1m6Gp8qxh+3NlnP7X1U7qP6P5dQY/MsRBNTh+e1ahJrkEm";

export const KAKAO_JS_KEY = process.env.NEXT_PUBLIC_KAKAO_JS_KEY;

let sdkPromise: Promise<KakaoSdk> | null = null;

/** 공유 버튼 클릭 시점엔 SDK가 준비돼 있어야 팝업이 막히지 않으므로 미리 로드해 둔다 */
export function loadKakaoSdk(): Promise<KakaoSdk> {
  const appKey = KAKAO_JS_KEY;
  if (!appKey) return Promise.reject(new Error("NEXT_PUBLIC_KAKAO_JS_KEY가 설정되지 않았습니다"));
  if (sdkPromise) return sdkPromise;

  sdkPromise = new Promise((resolve, reject) => {
    const init = () => {
      const kakao = window.Kakao;
      if (!kakao) return reject(new Error("카카오 SDK 로드 실패"));
      if (!kakao.isInitialized()) kakao.init(appKey);
      resolve(kakao);
    };
    if (window.Kakao) return init();

    const script = document.createElement("script");
    script.src = SDK_URL;
    script.integrity = SDK_INTEGRITY;
    script.crossOrigin = "anonymous";
    script.onload = init;
    script.onerror = () => {
      sdkPromise = null;
      reject(new Error("카카오 SDK 로드 실패"));
    };
    document.head.appendChild(script);
  });
  return sdkPromise;
}

/** 텍스트 템플릿 공유: 이미지 없이 코스 요약 + "코스 보기" 버튼 */
export function shareCourseToKakao(kakao: KakaoSdk, { text, url }: { text: string; url: string }) {
  kakao.Share.sendDefault({
    objectType: "text",
    // 텍스트 템플릿은 최대 200자
    text: text.length > 200 ? `${text.slice(0, 197)}...` : text,
    link: { mobileWebUrl: url, webUrl: url },
    buttonTitle: "코스 보기",
  });
}
