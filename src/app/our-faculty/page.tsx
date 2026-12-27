import Link from "next/link";
import { getPublicCatalog } from "@/lib/public-catalog";
import { PublicFacultyClient } from "@/components/public/public-faculty-client";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function OurFacultyPage() {
  const catalog = await getPublicCatalog();
  const s = catalog.siteSettings;

  if (!s.showFacultySection) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs space-y-4">
          <img
            src={s.logoLightUrl || "/logo.svg"}
            alt={s.brandName}
            className="h-10 mx-auto object-contain"
          />
          <h1 className="text-lg font-bold text-slate-900">Faculty Directory Temporarily Hidden</h1>
          <p className="text-sm text-slate-500">
            Our faculty directory is currently being updated. Please visit our main website for courses and admissions.
          </p>
          <Link
            href="/"
            className="inline-flex items-center justify-center rounded-xl px-5 py-2.5 text-sm font-semibold text-white"
            style={{ backgroundColor: s.primaryColor }}
          >
            Back to {s.brandName}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <PublicFacultyClient
      faculty={catalog.faculty}
      colleges={catalog.colleges.map((c) => ({ id: c.id, name: c.name, code: c.code }))}
      customLogoUrl={s.logoLightUrl}
      brandName={s.brandName}
      primaryColor={s.primaryColor}
      footerCopyrightText={s.footerCopyrightText}
    />
  );
}
