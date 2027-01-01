import { getPublicSiteSettings } from "@/lib/site-settings";
import { PortalLoginClient } from "@/components/auth/portal-login-client";

export const dynamic = "force-dynamic";

export default async function CollegeLoginPage() {
  const s = await getPublicSiteSettings();
  return (
    <PortalLoginClient
      portalScope="COLLEGE"
      customLogoUrl={s.logoLightUrl}
      darkLogoUrl={s.logoDarkUrl}
      brandName={s.brandName}
      primaryColor={s.primaryColor}
    />
  );
}
