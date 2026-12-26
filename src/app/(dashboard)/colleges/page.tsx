import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { CollegesClient } from "@/components/modules/colleges-client";

export const dynamic = "force-dynamic";

export default async function CollegesPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "colleges:read")) redirect("/dashboard");
  return <CollegesClient canWrite={hasPermission(user.role, "colleges:write")} />;
}
