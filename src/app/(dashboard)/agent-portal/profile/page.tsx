import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { AgentPortalProfileClient } from "@/components/modules/agent-portal/profile-client";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AgentPortalProfilePage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (user.role !== "AGENT") redirect("/agents");
  return <AgentPortalProfileClient />;
}
