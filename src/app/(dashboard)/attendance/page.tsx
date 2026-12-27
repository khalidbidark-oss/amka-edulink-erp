import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { getAttendanceEntryMode, isSuperAdminRole } from "@/lib/attendance-policy";
import { AttendanceClient } from "@/components/modules/attendance-client";

export const dynamic = "force-dynamic";

export default async function AttendancePage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "attendance:read")) redirect("/dashboard");
  const initialPolicyMode = await getAttendanceEntryMode();
  return (
    <AttendanceClient
      role={user.role}
      isSuperAdmin={isSuperAdminRole(user.role)}
      initialPolicyMode={initialPolicyMode}
      canMark={hasPermission(user.role, "attendance:mark")}
      canExport={hasPermission(user.role, "reports:export")}
    />
  );
}
