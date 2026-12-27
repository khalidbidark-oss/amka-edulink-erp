import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { getCloudinaryPublicStatus } from "@/lib/cloudinary-ai";
import { getSiteSettings } from "@/lib/site-settings";
import { SettingsClient } from "@/components/modules/settings-client";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  const isSuperAdmin = String(user.role).trim().toUpperCase() === "SUPER_ADMIN";
  if (!isSuperAdmin) redirect("/dashboard");

  const [siteSettings, cloudinaryStatus] = await Promise.all([
    getSiteSettings(),
    getCloudinaryPublicStatus(),
  ]);

  return (
    <SettingsClient
      userEmail={user.email}
      initialSettings={siteSettings}
      initialCloudinary={cloudinaryStatus}
    />
  );
}
