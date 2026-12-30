import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { ClientCollegesClient } from "@/components/modules/subscriptions/client-colleges-client";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function ClientCollegesSubscriptionPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (user.role === "AGENT") redirect("/agent-portal");
  if (user.role !== "SUPER_ADMIN") redirect("/dashboard");

  return <ClientCollegesClient />;
}
