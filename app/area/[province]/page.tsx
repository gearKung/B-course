import RegionGuide, { regionMetadata, resolveRegionOrNotFound } from "@/components/area/RegionGuide";

/**
 * /area/seoul — 시·도별 코스 가이드.
 * 빌드 때 미리 만들지 않고(네이버 검색 호출을 배포마다 몰아서 하지 않도록) 첫 방문 때 만든 뒤
 * 하루 동안 그대로 보여주고 다시 만든다 (ISR). lib/region-guide.ts의 GUIDE_REVALIDATE와 같은 값.
 */
export const revalidate = 86400;

export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: PageProps<"/area/[province]">) {
  const { province } = await params;
  return regionMetadata(resolveRegionOrNotFound(province));
}

export default async function Page({ params }: PageProps<"/area/[province]">) {
  const { province } = await params;
  return <RegionGuide region={resolveRegionOrNotFound(province)} />;
}
