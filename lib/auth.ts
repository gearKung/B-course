import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

/**
 * 카카오·네이버 간편 로그인 (모두의 코스에 코스를 올릴 때만 쓴다).
 * 라이브러리 없이 OAuth 표준 순서대로: 로그인 창으로 보냄 → 돌아온 code로 서버가 열쇠를 받아 → 회원 번호·닉네임 조회.
 * 로그인 상태는 서버만 만들 수 있게 서명한 쿠키(bc_session, 30일)로 둔다. 서버 저장소엔 아무것도 남기지 않는다.
 *
 * 회원 번호는 그대로 쓰지 않고 비밀값으로 섞어 바꾼 "작성자 번호"(authorId)만 글에 남긴다
 * (카카오·네이버 회원 번호를 저장하지 않고도 같은 사람의 글을 알아볼 수 있게).
 *
 * 환경 변수 (README 참고)
 *   AUTH_SECRET                    서명용 비밀값 (없으면 로그인을 끈다)
 *   KAKAO_REST_API_KEY             카카오 디벨로퍼스 앱의 REST API 키
 *   KAKAO_CLIENT_SECRET            그 키의 클라이언트 시크릿 (2025.12 개편 뒤 새 키는 기본으로 켜져 있어 사실상 필수)
 *   NAVER_LOGIN_CLIENT_ID / _SECRET  네이버 개발자센터 "네이버 로그인" 앱
 */

export type Provider = "kakao" | "naver";
export type Session = { id: string; nickname: string; provider: Provider; iat: number };

export const SESSION_COOKIE = "bc_session";
export const STATE_COOKIE = "bc_oauth";
const SESSION_DAYS = 30;
const NICKNAME_MAX = 20;

type ProviderConfig = {
  label: string;
  clientId: () => string | undefined;
  clientSecret: () => string | undefined;
  secretRequired: boolean;
  authorizeUrl: string;
  tokenUrl: string;
  profileUrl: string;
};

export const PROVIDERS: Record<Provider, ProviderConfig> = {
  kakao: {
    label: "카카오",
    clientId: () => process.env.KAKAO_REST_API_KEY,
    clientSecret: () => process.env.KAKAO_CLIENT_SECRET,
    secretRequired: false,
    authorizeUrl: "https://kauth.kakao.com/oauth/authorize",
    tokenUrl: "https://kauth.kakao.com/oauth/token",
    profileUrl: "https://kapi.kakao.com/v2/user/me",
  },
  naver: {
    label: "네이버",
    clientId: () => process.env.NAVER_LOGIN_CLIENT_ID,
    clientSecret: () => process.env.NAVER_LOGIN_CLIENT_SECRET,
    secretRequired: true,
    authorizeUrl: "https://nid.naver.com/oauth2.0/authorize",
    tokenUrl: "https://nid.naver.com/oauth2.0/token",
    profileUrl: "https://openapi.naver.com/v1/nid/me",
  },
};

export const isProvider = (value: unknown): value is Provider => value === "kakao" || value === "naver";

const secret = () => process.env.AUTH_SECRET ?? "";

/** 키가 다 있는 로그인 방법 (비밀값이 없으면 둘 다 끈다) */
export function enabledProviders(): Provider[] {
  if (secret().length < 16) return [];
  return (Object.keys(PROVIDERS) as Provider[]).filter((p) => {
    const c = PROVIDERS[p];
    return Boolean(c.clientId()) && (!c.secretRequired || Boolean(c.clientSecret()));
  });
}

const b64url = (text: string) => Buffer.from(text, "utf8").toString("base64url");
const fromB64url = (text: string) => Buffer.from(text, "base64url").toString("utf8");
const sign = (text: string) => createHmac("sha256", secret()).update(text).digest("base64url");

function sameText(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** 카카오·네이버 회원 번호 → 이 사이트의 작성자 번호 (되돌릴 수 없다) */
export const authorIdOf = (provider: Provider, providerUserId: string) =>
  createHmac("sha256", secret()).update(`author:${provider}:${providerUserId}`).digest("base64url").slice(0, 22);

export function cleanNickname(value: unknown, provider: Provider) {
  const text = String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, NICKNAME_MAX);
  return text || `${PROVIDERS[provider].label} 사용자`;
}

/** 로그인 쿠키 값: 내용(base64) + "." + 서명 */
export function makeSession(provider: Provider, providerUserId: string, nickname: string) {
  const session: Session = { id: authorIdOf(provider, providerUserId), nickname: cleanNickname(nickname, provider), provider, iat: Date.now() };
  const body = b64url(JSON.stringify(session));
  return `${body}.${sign(body)}`;
}

export function readSession(value: string | undefined | null): Session | null {
  if (!value || secret().length < 16) return null;
  const [body, signature] = value.split(".");
  if (!body || !signature || !sameText(signature, sign(body))) return null;
  try {
    const session = JSON.parse(fromB64url(body)) as Session;
    if (!isProvider(session.provider) || typeof session.id !== "string" || typeof session.nickname !== "string") return null;
    if (Date.now() - Number(session.iat) > SESSION_DAYS * 86_400_000) return null;
    return session;
  } catch {
    return null;
  }
}

/** 서버 화면·서버 함수에서 지금 로그인한 사람 */
export async function getCurrentUser(): Promise<Session | null> {
  return readSession((await cookies()).get(SESSION_COOKIE)?.value);
}

export function sessionCookie(value: string, secure: boolean) {
  return { name: SESSION_COOKIE, value, httpOnly: true, sameSite: "lax" as const, secure, path: "/", maxAge: SESSION_DAYS * 86_400 };
}

/** 로그인 뒤 돌아갈 곳: 이 사이트 안의 주소만 ("//다른사이트"로 빼돌리지 못하게) */
export function safeReturnTo(value: unknown) {
  const text = typeof value === "string" ? value : "";
  return text.startsWith("/") && !text.startsWith("//") && !text.startsWith("/\\") && text.length < 500 ? text : "/";
}

export function withQuery(path: string, key: string, value: string) {
  const url = new URL(path, "http://x");
  url.searchParams.set(key, value);
  return url.pathname + url.search + url.hash;
}

/** 로그인 창으로 보낼 때 같이 넣는 무작위 값 (돌아올 때 같은지 확인 → 다른 사이트가 끼어든 로그인을 막는다) */
export const newState = () => randomBytes(16).toString("hex");

/** 상태 쿠키: "카카오.무작위값.돌아갈곳" 서명 */
export function makeStateCookie(provider: Provider, state: string, returnTo: string) {
  const body = `${provider}.${state}.${b64url(returnTo)}`;
  return `${body}.${sign(body)}`;
}

export function readStateCookie(value: string | undefined | null) {
  if (!value) return null;
  const parts = value.split(".");
  if (parts.length !== 4) return null;
  const [provider, state, returnTo, signature] = parts;
  if (!isProvider(provider) || !sameText(signature, sign(`${provider}.${state}.${returnTo}`))) return null;
  return { provider, state, returnTo: safeReturnTo(fromB64url(returnTo)) };
}

export function authorizeUrl(provider: Provider, redirectUri: string, state: string) {
  const c = PROVIDERS[provider];
  const url = new URL(c.authorizeUrl);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", c.clientId() ?? "");
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("state", state);
  // 카카오는 닉네임만 받는다 (프로필 사진·이메일 등은 받지 않는다)
  if (provider === "kakao") url.searchParams.set("scope", "profile_nickname");
  return url.toString();
}

/** 돌아온 code로 열쇠를 받아 회원 번호·닉네임을 가져온다 */
export async function fetchProfile(provider: Provider, code: string, redirectUri: string, state: string): Promise<{ providerUserId: string; nickname: string }> {
  const c = PROVIDERS[provider];
  const form = new URLSearchParams({ grant_type: "authorization_code", client_id: c.clientId() ?? "", redirect_uri: redirectUri, code });
  if (provider === "naver") form.set("state", state);
  const clientSecret = c.clientSecret();
  if (clientSecret) form.set("client_secret", clientSecret);
  const tokenRes = await fetch(c.tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded;charset=utf-8" },
    body: form,
    cache: "no-store",
  });
  const token = (await tokenRes.json().catch(() => ({}))) as { access_token?: string; error?: string };
  if (!tokenRes.ok || !token.access_token) throw new Error(`token ${tokenRes.status} ${token.error ?? ""}`);

  const profileRes = await fetch(c.profileUrl, { headers: { Authorization: `Bearer ${token.access_token}` }, cache: "no-store" });
  const profile = (await profileRes.json().catch(() => ({}))) as Record<string, unknown>;
  if (!profileRes.ok) throw new Error(`profile ${profileRes.status}`);

  if (provider === "kakao") {
    const account = profile.kakao_account as { profile?: { nickname?: string } } | undefined;
    const properties = profile.properties as { nickname?: string } | undefined;
    if (profile.id === undefined) throw new Error("kakao id");
    return { providerUserId: String(profile.id), nickname: account?.profile?.nickname ?? properties?.nickname ?? "" };
  }
  const response = profile.response as { id?: string; nickname?: string; name?: string } | undefined;
  if (profile.resultcode !== "00" || !response?.id) throw new Error("naver id");
  return { providerUserId: response.id, nickname: response.nickname ?? response.name ?? "" };
}
