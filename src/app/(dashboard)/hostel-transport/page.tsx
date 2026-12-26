import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { HostelTransportClient } from "@/components/modules/hostel-transport-client";

export const dynamic = "force-dynamic";

export default async function HostelTransportPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "hostel:read")) redirect("/dashboard");

  const isSuperAdmin = user.role === "SUPER_ADMIN";
  const colleges = isSuperAdmin
    ? await db.college.findMany({
        where: { isActive: true },
        orderBy: { name: "asc" },
        select: { id: true, name: true, code: true },
      })
    : [];

  return (
    <HostelTransportClient
      canManage={hasPermission(user.role, "hostel:manage")}
      isSuperAdmin={isSuperAdmin}
      userCollegeId={user.collegeId}
      colleges={colleges}
    />
  );
}
