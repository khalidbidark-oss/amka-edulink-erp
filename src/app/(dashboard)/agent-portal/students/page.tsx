import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { AgentPortalStudentsClient } from "@/components/modules/agent-portal/students-client";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AgentPortalStudentsPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (user.role !== "AGENT") redirect("/agents");
  return <AgentPortalStudentsClient />;
}
