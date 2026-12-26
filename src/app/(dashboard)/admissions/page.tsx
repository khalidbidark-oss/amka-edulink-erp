import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { AdmissionsClient } from "@/components/modules/admissions-client";

export const dynamic = "force-dynamic";

export default async function AdmissionsPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "admissions:read")) redirect("/dashboard");
  return (
    <AdmissionsClient
      role={user.role}
      isSuperAdmin={user.role === "SUPER_ADMIN"}
      canWrite={hasPermission(user.role, "admissions:write")}
      canVerify={hasPermission(user.role, "admissions:verify")}
      canConfirm={hasPermission(user.role, "admissions:confirm")}
      canUploadDocs={hasPermission(user.role, "documents:upload")}
      canVerifyDocs={hasPermission(user.role, "documents:verify")}
    />
  );
}
