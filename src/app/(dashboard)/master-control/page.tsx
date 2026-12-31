import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { MasterControlClient } from "@/components/modules/master-control-client";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function MasterControlPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (user.role === "AGENT") redirect("/agent-portal");
  if (user.role !== "SUPER_ADMIN") redirect("/dashboard");

  return <MasterControlClient />;
}
