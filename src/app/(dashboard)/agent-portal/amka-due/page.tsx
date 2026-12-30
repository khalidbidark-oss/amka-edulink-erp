import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { AgentPortalAmkaDueClient } from "@/components/modules/agent-portal/amka-due-client";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AgentPortalAmkaDuePage() {
  const user = await getSessionContext();
  if (!user) redirect("/agent-login");
  if (user.role !== "AGENT") redirect("/agents/payments");
  return <AgentPortalAmkaDueClient />;
}
