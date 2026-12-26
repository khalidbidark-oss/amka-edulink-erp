import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { DashboardClient } from "@/components/modules/dashboard-client";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  return <DashboardClient user={user} />;
}
