import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSessionContext } from "@/lib/auth";
import { AppShell } from "@/components/layout/app-shell";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getSessionContext().catch(() => null);
  if (!user) {
    redirect("/login");
  }
  const logoSetting = await db.siteSetting
    .findUnique({ where: { key: "custom_logo" }, select: { updatedAt: true } })
    .catch(() => null);
  const customLogoUrl = logoSetting
    ? `/api/public/media/site-logo?v=${logoSetting.updatedAt.getTime()}`
    : null;
  return (
    <AppShell user={user} customLogoUrl={customLogoUrl}>
      {children}
    </AppShell>
  );
}
