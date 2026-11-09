/**
 * Kakao JavaScript SDK v2 중 이 프로젝트에서 사용하는 공유 부분만 선언한 최소 타입.
 * https://developers.kakao.com/docs/latest/ko/kakaotalk-share/js-link
 */
type KakaoLink = { mobileWebUrl?: string; webUrl?: string };

type KakaoTextTemplate = {
  objectType: "text";
  text: string;
  link: KakaoLink;
  buttonTitle?: string;
};

/** 피드 템플릿: 이미지 + 제목 + 설명 + 버튼 */
type KakaoFeedTemplate = {
  objectType: "feed";
  content: {
    title: string;
    description?: string;
    imageUrl: string;
    imageWidth?: number;
    imageHeight?: number;
    link: KakaoLink;
  };
  buttons?: { title: string; link: KakaoLink }[];
};

type KakaoSdk = {
  init(appKey: string): void;
  isInitialized(): boolean;
  Share: {
    sendDefault(template: KakaoTextTemplate | KakaoFeedTemplate): void;
  };
};

interface Window {
  Kakao?: KakaoSdk;
}
