import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { DashboardClient } from "@/components/modules/dashboard-client";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function DashboardPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (user.role === "AGENT") redirect("/agent-portal");
  if (
    user.role !== "SUPER_ADMIN" &&
    !user.effectiveModules.includes("dashboard") &&
    user.firstAccessibleRoute &&
    user.firstAccessibleRoute !== "/dashboard"
  ) {
    redirect(user.firstAccessibleRoute);
  }
  return <DashboardClient user={user} />;
}
