# B - Course

## 환경 변수 (`.env.local`)

```bash
# 네이버 클라우드 플랫폼 > Maps > Application의 Client ID (Web 서비스 URL에 http://localhost:3000 등록)
NEXT_PUBLIC_NAVER_MAP_CLIENT_ID=...
# 장소 검색/주변 추천용 네이버 개발자센터 "검색" API 애플리케이션 키 (서버 전용, developers.naver.com)
NAVER_SEARCH_CLIENT_ID=...
NAVER_SEARCH_CLIENT_SECRET=...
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
