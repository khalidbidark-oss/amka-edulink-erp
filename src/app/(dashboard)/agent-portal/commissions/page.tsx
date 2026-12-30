import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default function AgentPortalCommissionsRedirectPage() {
  redirect("/agent-portal/payments");
}
