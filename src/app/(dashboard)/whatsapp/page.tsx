import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { WhatsAppClient } from "@/components/modules/whatsapp-client";

export const dynamic = "force-dynamic";

export default async function WhatsAppPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "whatsapp:read")) redirect("/dashboard");
  return <WhatsAppClient canManage={hasPermission(user.role, "whatsapp:manage")} />;
}
