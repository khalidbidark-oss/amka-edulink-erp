import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { BrandingClient } from "@/components/modules/subscriptions/branding-client";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function SubscriptionBrandingPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (user.role === "AGENT") redirect("/agent-portal");
  if (user.role !== "SUPER_ADMIN") redirect("/dashboard");

  return <BrandingClient />;
}
