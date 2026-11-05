# B - Course

## 환경 변수 (`.env.local`)

```bash
# [필수] 네이버 클라우드 플랫폼 > Maps > Application의 Client ID
#   - Web 서비스 URL에 http://localhost:3000, 배포 도메인 등록
#   - 서비스 선택에서 Dynamic Map + Geocoding 체크 (장소/주소 검색은 지도 SDK Geocoder로 동작)
NEXT_PUBLIC_NAVER_MAP_CLIENT_ID=...
# [권장] 상호명 키워드 검색("더현대") + 주변 추천용 NAVER API HUB "지역" API 키 (서버 전용, NEXT_PUBLIC_ 금지)
#   NCP 콘솔 > NAVER API HUB > Application 등록(지역 API 선택) > 인증 정보
#   없으면 주소 검색만 동작하고 주변 추천 탭이 숨겨짐
NAVER_API_HUB_CLIENT_ID=...
NAVER_API_HUB_CLIENT_SECRET=...
# [권장] 카카오톡 공유 버튼용 카카오 디벨로퍼스 앱의 JavaScript 키 (브라우저 노출용 공개 키)
#   앱 설정 > 플랫폼 > Web 사이트 도메인에 https://www.bcourse.co.kr, http://localhost:3000 등록
#   없으면 카카오톡 버튼이 숨겨지고 링크 복사/공유만 동작
NEXT_PUBLIC_KAKAO_JS_KEY=...
# 배포 도메인 (sitemap.xml / robots.txt / rss.xml / canonical 링크에 사용)
NEXT_PUBLIC_SITE_URL=https://your-domain.com
```

## Getting Started
## re_Clone2
First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

폰트는 [Pretendard](https://github.com/orioncactus/pretendard)를 CDN(`app/globals.css`)으로 불러옵니다.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
