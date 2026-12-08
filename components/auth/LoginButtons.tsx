"use client";

/** 카카오·네이버 로그인 버튼 (각 회사 버튼 색 규칙: 카카오 노랑 #FEE500 + 검은 글자, 네이버 초록 #03C75A + 흰 글자) */
export type LoginProvider = "kakao" | "naver";

/** 카카오·네이버 로그인 창으로 보낸다. 로그인하면 returnTo(이 사이트 안 주소)로 돌아온다 (로그인 창은 다른 사이트라 페이지 이동이 아닌 주소 이동) */
export function goLogin(provider: LoginProvider, returnTo: string) {
  const url = new URL(`/api/auth/${provider}`, window.location.origin);
  url.searchParams.set("returnTo", returnTo);
  window.location.assign(url.toString());
}

const KakaoMark = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5 shrink-0 fill-current">
    <path d="M12 3C6.48 3 2 6.58 2 11c0 2.85 1.86 5.35 4.66 6.77l-.95 3.49c-.08.31.27.56.54.38l4.16-2.76c.52.07 1.05.12 1.59.12 5.52 0 10-3.58 10-8S17.52 3 12 3z" />
  </svg>
);

const NaverMark = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 shrink-0 fill-current">
    <path d="M16.27 3v9.36L7.73 3H3v18h4.73v-9.36L16.27 21H21V3z" />
  </svg>
);

/** 어느 계정으로 로그인했는지 보여 주는 동그라미. large: "내 코스" 계정 칸처럼 크게 */
export function ProviderMark({ provider, large = false }: { provider: LoginProvider; large?: boolean }) {
  const box = large ? "h-10 w-10" : "h-5 w-5";
  return provider === "kakao" ? (
    <span className={`inline-flex shrink-0 ${box} items-center justify-center rounded-full bg-[#FEE500] text-[#191919]`} title="카카오">
      <svg viewBox="0 0 24 24" aria-hidden="true" className={`${large ? "h-5 w-5" : "h-3 w-3"} fill-current`}>
        <path d="M12 3C6.48 3 2 6.58 2 11c0 2.85 1.86 5.35 4.66 6.77l-.95 3.49c-.08.31.27.56.54.38l4.16-2.76c.52.07 1.05.12 1.59.12 5.52 0 10-3.58 10-8S17.52 3 12 3z" />
      </svg>
    </span>
  ) : (
    <span className={`inline-flex shrink-0 ${box} items-center justify-center rounded-full bg-[#03C75A] text-white`} title="네이버">
      <svg viewBox="0 0 24 24" aria-hidden="true" className={`${large ? "h-4 w-4" : "h-2.5 w-2.5"} fill-current`}>
        <path d="M16.27 3v9.36L7.73 3H3v18h4.73v-9.36L16.27 21H21V3z" />
      </svg>
    </span>
  );
}

export default function LoginButtons({ providers, onLogin }: { providers: LoginProvider[]; onLogin: (provider: LoginProvider) => void }) {
  return (
    <div className="flex flex-col gap-2">
      {providers.includes("kakao") && (
        <button
          type="button"
          onClick={() => onLogin("kakao")}
          className="flex h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-[#FEE500] text-[15px] font-bold text-[#191919] transition-opacity hover:opacity-90"
        >
          <KakaoMark />
          카카오로 로그인
        </button>
      )}
      {providers.includes("naver") && (
        <button
          type="button"
          onClick={() => onLogin("naver")}
          className="flex h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-[#03C75A] text-[15px] font-bold text-white transition-opacity hover:opacity-90"
        >
          <NaverMark />
          네이버로 로그인
        </button>
      )}
    </div>
  );
}
