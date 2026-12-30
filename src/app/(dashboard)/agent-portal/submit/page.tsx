import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { AgentPortalSubmitClient } from "@/components/modules/agent-portal/submit-client";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AgentPortalSubmitPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (user.role !== "AGENT") redirect("/agents");
  return <AgentPortalSubmitClient />;
}
