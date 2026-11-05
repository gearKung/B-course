/**
 * Kakao JavaScript SDK v2 중 이 프로젝트에서 사용하는 공유 부분만 선언한 최소 타입.
 * https://developers.kakao.com/docs/latest/ko/kakaotalk-share/js-link
 */
type KakaoTextTemplate = {
  objectType: "text";
  text: string;
  link: { mobileWebUrl?: string; webUrl?: string };
  buttonTitle?: string;
};

type KakaoSdk = {
  init(appKey: string): void;
  isInitialized(): boolean;
  Share: {
    sendDefault(template: KakaoTextTemplate): void;
  };
};

interface Window {
  Kakao?: KakaoSdk;
}
