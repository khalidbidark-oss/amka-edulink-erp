import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { TimetableClient } from "@/components/modules/timetable-client";

export const dynamic = "force-dynamic";

export default async function TimetablePage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "timetable:read")) redirect("/dashboard");
  return <TimetableClient canWrite={hasPermission(user.role, "timetable:write")} />;
}
