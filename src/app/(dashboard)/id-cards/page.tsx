import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { IdCardsClient } from "@/components/modules/id-cards-client";

export const dynamic = "force-dynamic";

export default async function IdCardsPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "idcards:read")) redirect("/dashboard");
  return <IdCardsClient canManage={hasPermission(user.role, "idcards:manage")} />;
}
