/**
 * 네이버 지도 JavaScript API v3 중 이 프로젝트에서 사용하는 부분만 선언한 최소 타입.
 * https://navermaps.github.io/maps.js.ncp/docs/
 */
declare namespace naver.maps {
  class LatLng {
    constructor(lat: number, lng: number);
    lat(): number;
    lng(): number;
  }

  class LatLngBounds {
    constructor(sw: LatLng, ne: LatLng);
    extend(latlng: LatLng): LatLngBounds;
  }

  class Point {
    constructor(x: number, y: number);
  }

  type HtmlIcon = { content: string | HTMLElement; anchor?: Point };

  interface MapOptions {
    center: LatLng;
    zoom?: number;
    minZoom?: number;
    zoomControl?: boolean;
    zoomControlOptions?: { position: Position; style?: ZoomControlStyle };
    mapDataControl?: boolean;
    scaleControl?: boolean;
  }

  class Map {
    constructor(element: HTMLElement | string, options: MapOptions);
    panTo(latlng: LatLng, transitionOptions?: { duration?: number; easing?: string }): void;
    fitBounds(bounds: LatLngBounds, margin?: { top?: number; right?: number; bottom?: number; left?: number }): void;
    setCenter(latlng: LatLng): void;
    getZoom(): number;
    setZoom(zoom: number, effect?: boolean): void;
    destroy(): void;
  }

  interface MarkerOptions {
    position: LatLng;
    map?: Map | null;
    icon?: HtmlIcon;
    title?: string;
    zIndex?: number;
  }

  class Marker {
    constructor(options: MarkerOptions);
    setMap(map: Map | null): void;
    getPosition(): LatLng;
    setIcon(icon: HtmlIcon): void;
  }

  interface PolylineOptions {
    map?: Map | null;
    path: LatLng[];
    strokeColor?: string;
    strokeWeight?: number;
    strokeOpacity?: number;
    strokeStyle?: "solid" | "shortdash" | "shortdot" | "dash" | "longdash";
    strokeLineCap?: "butt" | "round" | "square";
    endIcon?: number;
    endIconSize?: number;
  }

  class Polyline {
    constructor(options: PolylineOptions);
    setMap(map: Map | null): void;
    setPath(path: LatLng[]): void;
  }

  interface InfoWindowOptions {
    content: string | HTMLElement;
    borderWidth?: number;
    backgroundColor?: string;
    anchorColor?: string;
    disableAnchor?: boolean;
    pixelOffset?: Point;
  }

  class InfoWindow {
    constructor(options: InfoWindowOptions);
    open(map: Map, anchor: Marker | LatLng): void;
    close(): void;
    setContent(content: string | HTMLElement): void;
    getMap(): Map | null;
  }

  type MapEventListener = unknown;

  namespace Event {
    function addListener(target: unknown, eventName: string, listener: (...args: unknown[]) => void): MapEventListener;
    function removeListener(listener: MapEventListener | MapEventListener[]): void;
  }

  enum Position {
    TOP_RIGHT = 3,
    RIGHT_CENTER = 6,
  }

  enum ZoomControlStyle {
    LARGE = 1,
    SMALL = 2,
  }

  enum PointingIcon {
    OPEN_ARROW = 1,
  }

  /** Geocoder 서브모듈 (maps.js?submodules=geocoder) */
  namespace Service {
    enum Status {
      OK = 200,
      ERROR = 500,
    }

    type AddressElement = {
      types: string[];
      longName: string;
      shortName: string;
      code: string;
    };

    type Address = {
      roadAddress: string;
      jibunAddress: string;
      englishAddress: string;
      addressElements: AddressElement[];
      /** 경도 */
      x: string;
      /** 위도 */
      y: string;
      distance: number;
    };

    type GeocodeResponse = {
      v2: {
        status: { code: number; name: string; message: string };
        meta: { totalCount: number; page: number; count: number };
        addresses: Address[];
        errorMessage: string;
      };
    };

    function geocode(
      options: { query: string; coordinate?: string; page?: number; count?: number },
      callback: (status: Status, response: GeocodeResponse) => void,
    ): void;
  }
}

interface Window {
  naver?: { maps: typeof naver.maps };
  /** 네이버 지도 인증 실패 시 SDK가 호출하는 전역 콜백 */
  navermap_authFailure?: () => void;
}
