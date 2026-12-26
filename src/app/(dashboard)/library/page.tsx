import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { LibraryClient } from "@/components/modules/library-client";

export const dynamic = "force-dynamic";

export default async function LibraryPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "library:read")) redirect("/dashboard");
  return (
    <LibraryClient
      canManage={hasPermission(user.role, "library:manage")}
      canExport={hasPermission(user.role, "reports:export")}
    />
  );
}
