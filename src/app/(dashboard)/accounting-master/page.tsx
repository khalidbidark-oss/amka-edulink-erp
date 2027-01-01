import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { AccountingMasterClient } from "@/components/modules/accounting-master-client";

export const dynamic = "force-dynamic";

export default async function AccountingMasterPage() {
  const ctx = await getSessionContext();
  if (!ctx) redirect("/login");
  if (ctx.role === "AGENT") redirect("/agent-portal");
  if (ctx.role === "STUDENT") redirect("/student-portal");
  if (!["SUPER_ADMIN", "ORG_ADMIN", "ACCOUNTANT"].includes(String(ctx.role).toUpperCase())) {
    redirect("/dashboard");
  }

  return <AccountingMasterClient />;
}
