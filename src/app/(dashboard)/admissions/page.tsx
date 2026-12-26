import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { AdmissionsClient } from "@/components/modules/admissions-client";

export const dynamic = "force-dynamic";

export default async function AdmissionsPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "admissions:read")) redirect("/dashboard");
  const isSuperAdmin = String(user.role).toUpperCase() === "SUPER_ADMIN";
  const canEdit =
    isSuperAdmin ||
    user.role === "COLLEGE_ADMIN" ||
    user.role === "ADMISSION_STAFF";
  return (
    <AdmissionsClient
      role={user.role}
      isSuperAdmin={isSuperAdmin}
      canWrite={hasPermission(user.role, "admissions:write")}
      canEdit={canEdit}
      canVerify={hasPermission(user.role, "admissions:verify")}
      canConfirm={hasPermission(user.role, "admissions:confirm")}
      canUploadDocs={hasPermission(user.role, "documents:upload")}
      canVerifyDocs={hasPermission(user.role, "documents:verify")}
      canExport={hasPermission(user.role, "reports:export")}
      canReadAgents={hasPermission(user.role, "agents:read")}
    />
  );
}
