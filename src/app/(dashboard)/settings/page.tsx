import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { SettingsClient } from "@/components/modules/settings-client";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "settings:manage")) redirect("/dashboard");

  const logoSetting = await db.siteSetting
    .findUnique({ where: { key: "custom_logo" }, select: { updatedAt: true } })
    .catch(() => null);

  return (
    <SettingsClient
      initialCustomLogoUrl={
        logoSetting ? `/api/public/media/site-logo?v=${logoSetting.updatedAt.getTime()}` : null
      }
    />
  );
}
