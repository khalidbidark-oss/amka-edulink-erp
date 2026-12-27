import { getPublicCatalog } from "@/lib/public-catalog";
import { PublicFacultyClient } from "@/components/public/public-faculty-client";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function OurFacultyPage() {
  const catalog = await getPublicCatalog();

  return (
    <PublicFacultyClient
      faculty={catalog.faculty}
      colleges={catalog.colleges.map((c) => ({ id: c.id, name: c.name, code: c.code }))}
      customLogoUrl={catalog.customLogoUrl}
    />
  );
}
