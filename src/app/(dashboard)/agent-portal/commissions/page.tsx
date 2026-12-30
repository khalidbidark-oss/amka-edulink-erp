import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { AgentPortalCommissionsClient } from "@/components/modules/agent-portal/commissions-client";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AgentPortalCommissionsPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (user.role !== "AGENT") redirect("/agents");
  return <AgentPortalCommissionsClient />;
}
