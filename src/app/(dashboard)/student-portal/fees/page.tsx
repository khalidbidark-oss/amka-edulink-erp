import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { StudentFeesClient } from "@/components/modules/student-portal/student-fees-client";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function StudentPortalFeesPage() {
  const user = await getSessionContext();
  if (!user) redirect("/student-login");
  if (user.role === "AGENT") redirect("/agent-portal");
  if (user.role !== "STUDENT") redirect("/dashboard");

  return <StudentFeesClient />;
}
