import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { AttendanceClient } from "@/components/modules/attendance-client";

export const dynamic = "force-dynamic";

export default async function AttendancePage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "attendance:read")) redirect("/dashboard");
  return (
    <AttendanceClient
      role={user.role}
      canMark={hasPermission(user.role, "attendance:mark")}
      canExport={hasPermission(user.role, "reports:export")}
    />
  );
}
