import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { AgentPortalStudentCollectionClient } from "@/components/modules/agent-portal/student-collection-client";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AgentStudentCollectionPage() {
  const user = await getSessionContext();
  if (!user) redirect("/agent-login");
  if (user.role !== "AGENT") redirect("/agents");
  return <AgentPortalStudentCollectionClient mode="collect" />;
}
