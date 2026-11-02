const SCRIPT_ID = "naver-maps-sdk";

let sdkPromise: Promise<typeof naver.maps> | null = null;

/**
 * 네이버 지도 JS SDK(v3) + Geocoder 서브모듈 로드 (페이지당 한 번).
 * Geocoder는 NCP 콘솔 > Maps > Application에서 "Geocoding"을 함께 선택해야 동작한다.
 */
export function loadNaverSdk(clientId: string): Promise<typeof naver.maps> {
  if (window.naver?.maps) return Promise.resolve(window.naver.maps);
  if (sdkPromise) return sdkPromise;

  sdkPromise = new Promise((resolve, reject) => {
    window.navermap_authFailure = () => reject(new Error("네이버 지도 인증 실패: Client ID와 서비스 URL 등록을 확인하세요"));

    const script = document.createElement("script");
    script.id = SCRIPT_ID;
    script.src = `https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=${clientId}&submodules=geocoder`;
    script.onload = () => (window.naver?.maps ? resolve(window.naver.maps) : reject(new Error("네이버 지도 SDK 로드 실패")));
    script.onerror = () => {
      sdkPromise = null;
      reject(new Error("네이버 지도 SDK 로드 실패"));
    };
    document.head.appendChild(script);
  });
  return sdkPromise;
}
