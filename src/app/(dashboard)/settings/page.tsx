import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { getCloudinaryPublicStatus } from "@/lib/cloudinary-ai";
import { SettingsClient } from "@/components/modules/settings-client";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "settings:manage")) redirect("/dashboard");

  const isSuperAdmin = String(user.role).toUpperCase() === "SUPER_ADMIN";
  const [logoSetting, cloudinaryStatus] = await Promise.all([
    db.siteSetting
      .findUnique({ where: { key: "custom_logo" }, select: { updatedAt: true } })
      .catch(() => null),
    isSuperAdmin ? getCloudinaryPublicStatus() : Promise.resolve(null),
  ]);

  return (
    <SettingsClient
      isSuperAdmin={isSuperAdmin}
      initialCustomLogoUrl={
        logoSetting ? `/api/public/media/site-logo?v=${logoSetting.updatedAt.getTime()}` : null
      }
      initialCloudinary={cloudinaryStatus}
    />
  );
}
