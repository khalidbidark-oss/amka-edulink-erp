import { getPublicSiteSettings } from "@/lib/site-settings";
import { LoginClient } from "@/components/auth/login-client";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const s = await getPublicSiteSettings();

  return (
    <LoginClient
      customLogoUrl={s.logoLightUrl}
      darkLogoUrl={s.logoDarkUrl}
      brandName={s.brandName}
      primaryColor={s.primaryColor}
    />
  );
}
