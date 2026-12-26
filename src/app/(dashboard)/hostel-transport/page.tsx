import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { HostelTransportClient } from "@/components/modules/hostel-transport-client";

export const dynamic = "force-dynamic";

export default async function HostelTransportPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "hostel:read")) redirect("/dashboard");
  return <HostelTransportClient canManage={hasPermission(user.role, "hostel:manage")} />;
}
