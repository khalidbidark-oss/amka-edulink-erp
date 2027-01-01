import { getPublicCatalog } from "@/lib/public-catalog";
import { PublicApplyPortal } from "@/components/public/PublicApplyPortal";

export const dynamic = "force-dynamic";

export default async function ApplyPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; course?: string }>;
}) {
  const [catalog, sp] = await Promise.all([getPublicCatalog(), searchParams]);
  const initialTab = sp.tab === "agent" ? "agent" : "student";
  const initialCourseParam = typeof sp.course === "string" ? sp.course : "";

  return (
    <PublicApplyPortal
      initialCatalog={catalog}
      initialTab={initialTab}
      initialCourseParam={initialCourseParam}
    />
  );
}
