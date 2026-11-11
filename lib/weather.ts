import "server-only";
import type { LatLng } from "@/lib/course/types";

/**
 * 오늘 비·눈 소식 (기상청 단기예보, 공공데이터포털).
 * KMA_SERVICE_KEY(공공데이터포털 "일반 인증키(Decoding)")가 있을 때만 동작하고, 없으면 날씨 안내를 숨긴다.
 * 지역 중심 좌표만 보내며 이용자 위치는 쓰지 않는다.
 */

const ENDPOINT = "https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/getVilageFcst";

export type RainForecast = {
  /** 오늘 남은 시간(밤 10시까지) 중 비·눈 예보가 있거나 강수확률이 높은지 */
  rainy: boolean;
  /** 오늘 남은 시간 중 가장 높은 강수확률(%) */
  pop: number;
  /** "비" | "눈" | "비/눈" | "소나기" (비 예보가 없으면 null) */
  kind: string | null;
  /** 비·눈이 시작되는 시각(시). 이미 오는 중이거나 예보가 없으면 null */
  fromHour: number | null;
};

export function isWeatherEnabled() {
  return Boolean(process.env.KMA_SERVICE_KEY);
}

/** 이 확률 이상이면 "비 소식"으로 본다 */
const RAINY_POP = 60;
/** 이 시각(시)까지의 예보만 본다 (데이트 일정 시간대) */
const UNTIL_HOUR = 22;

/** 위경도 → 기상청 격자(nx, ny). 기상청 공개 변환식(람베르트 정각원추도법) */
export function toGrid({ lat, lng }: LatLng) {
  const RE = 6371.00877;
  const GRID = 5.0;
  const DEGRAD = Math.PI / 180;
  const [SLAT1, SLAT2, OLON, OLAT, XO, YO] = [30 * DEGRAD, 60 * DEGRAD, 126 * DEGRAD, 38 * DEGRAD, 43, 136];
  const re = RE / GRID;
  let sn = Math.tan(Math.PI * 0.25 + SLAT2 * 0.5) / Math.tan(Math.PI * 0.25 + SLAT1 * 0.5);
  sn = Math.log(Math.cos(SLAT1) / Math.cos(SLAT2)) / Math.log(sn);
  const sf = (Math.pow(Math.tan(Math.PI * 0.25 + SLAT1 * 0.5), sn) * Math.cos(SLAT1)) / sn;
  const ro = (re * sf) / Math.pow(Math.tan(Math.PI * 0.25 + OLAT * 0.5), sn);
  const ra = (re * sf) / Math.pow(Math.tan(Math.PI * 0.25 + lat * DEGRAD * 0.5), sn);
  let theta = lng * DEGRAD - OLON;
  if (theta > Math.PI) theta -= 2 * Math.PI;
  if (theta < -Math.PI) theta += 2 * Math.PI;
  theta *= sn;
  return { nx: Math.floor(ra * Math.sin(theta) + XO + 0.5), ny: Math.floor(ro - ra * Math.cos(theta) + YO + 0.5) };
}

/** 한국 시각 기준 날짜·시각 */
function kstNow(now = new Date()) {
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return { date: kst.toISOString().slice(0, 10).replace(/-/g, ""), hour: kst.getUTCHours(), minute: kst.getUTCMinutes(), kst };
}

/** 단기예보 발표 시각(02·05·08·11·14·17·20·23시, 발표 후 약 10분 뒤 제공) 중 가장 최근 것 */
export function latestBase(now = new Date()) {
  const { date, hour, minute, kst } = kstNow(now);
  const minutes = hour * 60 + minute - 15;
  const bases = [2, 5, 8, 11, 14, 17, 20, 23].filter((h) => h * 60 <= minutes);
  if (bases.length > 0) return { baseDate: date, baseTime: `${String(bases[bases.length - 1]).padStart(2, "0")}00` };
  // 새벽 2시 15분 전이면 전날 23시 발표
  const yesterday = new Date(kst.getTime() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10).replace(/-/g, "");
  return { baseDate: yesterday, baseTime: "2300" };
}

type KmaItem = { category: string; fcstDate: string; fcstTime: string; fcstValue: string };

const PTY_KIND: Record<string, string> = { "1": "비", "2": "비/눈", "3": "눈", "4": "소나기" };

export async function getRainForecast(point: LatLng, now = new Date()): Promise<RainForecast | null> {
  const key = process.env.KMA_SERVICE_KEY;
  if (!key) return null;
  const { nx, ny } = toGrid(point);
  const { baseDate, baseTime } = latestBase(now);
  const params = new URLSearchParams({
    serviceKey: key,
    pageNo: "1",
    numOfRows: "400",
    dataType: "JSON",
    base_date: baseDate,
    base_time: baseTime,
    nx: String(nx),
    ny: String(ny),
  });
  const res = await fetch(`${ENDPOINT}?${params}`, { next: { revalidate: 1800 } });
  if (!res.ok) throw new Error(`기상청 예보를 불러오지 못했어요 (${res.status})`);
  // 인증키 오류 등은 JSON이 아닌 XML로 온다
  const data = (await res.json().catch(() => null)) as { response?: { header?: { resultCode?: string }; body?: { items?: { item?: KmaItem[] } } } } | null;
  if (data?.response?.header?.resultCode !== "00") throw new Error("기상청 예보 응답이 올바르지 않아요");
  const items = data.response.body?.items?.item ?? [];

  const { date, hour } = kstNow(now);
  const today = items.filter((i) => {
    const h = Number(i.fcstTime.slice(0, 2));
    return i.fcstDate === date && h >= hour && h <= UNTIL_HOUR;
  });
  if (today.length === 0) return { rainy: false, pop: 0, kind: null, fromHour: null };

  const pop = Math.max(0, ...today.filter((i) => i.category === "POP").map((i) => Number(i.fcstValue) || 0));
  const wet = today.filter((i) => i.category === "PTY" && i.fcstValue !== "0").sort((a, b) => a.fcstTime.localeCompare(b.fcstTime));
  const first = wet[0];
  const fromHour = first ? Number(first.fcstTime.slice(0, 2)) : null;
  return {
    rainy: wet.length > 0 || pop >= RAINY_POP,
    pop,
    kind: first ? (PTY_KIND[first.fcstValue] ?? "비") : null,
    fromHour: fromHour !== null && fromHour > hour ? fromHour : null,
  };
}
