import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { AccountsClient } from "@/components/modules/accounts-client";

export const dynamic = "force-dynamic";

export default async function AccountsPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  const isSuperAdmin = String(user.role).toUpperCase() === "SUPER_ADMIN";
  if (!isSuperAdmin && !hasPermission(user.role, "accounts:read")) {
    redirect("/dashboard");
  }

  const [colleges, wallets] = await Promise.all([
    db.college.findMany({
      where: isSuperAdmin || !user.collegeId ? { isActive: true } : { id: user.collegeId },
      orderBy: { name: "asc" },
      select: { id: true, name: true, code: true },
    }),
    db.pettyCashWallet.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      include: { college: { select: { name: true, code: true } } },
    }),
  ]);

  return (
    <AccountsClient
      isSuperAdmin={isSuperAdmin}
      canWrite={isSuperAdmin || hasPermission(user.role, "accounts:write")}
      canExport={hasPermission(user.role, "reports:export")}
      colleges={colleges}
      wallets={wallets.map((w) => ({
        id: w.id,
        name: w.name,
        label: w.college ? `${w.name} (${w.college.name})` : `${w.name} (AMKA EduLink HQ)`,
      }))}
    />
  );
}
