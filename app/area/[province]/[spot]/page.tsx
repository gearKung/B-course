import RegionGuide, { regionMetadata, resolveRegionOrNotFound } from "@/components/area/RegionGuide";

/** /area/seoul/seongsu — 세부 지역(핫스팟) 코스 가이드. 갱신 방식은 /area/[province]와 같다 */
export const revalidate = 86400;

export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: PageProps<"/area/[province]/[spot]">) {
  const { province, spot } = await params;
  return regionMetadata(resolveRegionOrNotFound(province, spot));
}

export default async function Page({ params }: PageProps<"/area/[province]/[spot]">) {
  const { province, spot } = await params;
  return <RegionGuide region={resolveRegionOrNotFound(province, spot)} />;
}
