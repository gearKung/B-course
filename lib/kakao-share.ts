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

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/**
 * 피드 템플릿 공유: 코스 미리보기 이미지(app/og) + 제목 + 장소 요약 + "코스 보기" 버튼.
 * imageUrl은 카카오 서버가 가져가므로 배포 주소(siteUrl 기준)여야 한다.
 */
export function shareCourseToKakao(
  kakao: KakaoSdk,
  {
    title,
    description,
    url,
    imageUrl,
    buttonTitle = "코스 보기",
    buttons,
  }: {
    title: string;
    description: string;
    url: string;
    imageUrl: string;
    buttonTitle?: string;
    /** 버튼을 2개까지 따로 정할 때 (예: 테스트 결과 "결과 보기" + "나도 테스트하기") */
    buttons?: { title: string; url: string }[];
  },
) {
  const link = { mobileWebUrl: url, webUrl: url };
  kakao.Share.sendDefault({
    objectType: "feed",
    content: {
      title: clip(title, 50),
      description: clip(description, 100),
      imageUrl,
      imageWidth: 1200,
      imageHeight: 630,
      link,
    },
    buttons: buttons?.length
      ? buttons.slice(0, 2).map((b) => ({ title: b.title, link: { mobileWebUrl: b.url, webUrl: b.url } }))
      : [{ title: buttonTitle, link }],
  });
}
