import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { StudentDashboardClient } from "@/components/modules/student-portal/student-dashboard-client";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function StudentPortalPage() {
  const user = await getSessionContext();
  if (!user) redirect("/student-login");
  if (user.role === "AGENT") redirect("/agent-portal");
  if (user.role !== "STUDENT") redirect("/dashboard");

  return <StudentDashboardClient />;
}
