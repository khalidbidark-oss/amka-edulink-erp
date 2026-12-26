import { getSessionContext } from "@/lib/auth";
import { getPublicCatalog } from "@/lib/public-catalog";
import { PublicSiteClient } from "@/components/public/public-site-client";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [catalog, session] = await Promise.all([
    getPublicCatalog(),
    getSessionContext().catch(() => null),
  ]);

  return (
    <PublicSiteClient
      initialCatalog={catalog}
      isAuthenticated={Boolean(session)}
    />
  );
}
