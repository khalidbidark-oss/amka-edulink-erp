import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { AgentPortalReceiptsClient } from "@/components/modules/agent-portal/receipts-client";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AgentPortalReceiptsPage() {
  const user = await getSessionContext();
  if (!user) redirect("/agent-login");
  if (user.role !== "AGENT") redirect("/agents");
  return <AgentPortalReceiptsClient />;
}
