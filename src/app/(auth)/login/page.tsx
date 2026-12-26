import { db } from "@/lib/db";
import { LoginClient } from "@/components/auth/login-client";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const logoSetting = await db.siteSetting
    .findUnique({ where: { key: "custom_logo" }, select: { updatedAt: true } })
    .catch(() => null);

  const customLogoUrl = logoSetting
    ? `/api/public/media/site-logo?v=${logoSetting.updatedAt.getTime()}`
    : null;

  return <LoginClient customLogoUrl={customLogoUrl} />;
}
