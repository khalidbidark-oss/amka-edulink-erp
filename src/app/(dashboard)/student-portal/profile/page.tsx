import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { StudentProfileClient } from "@/components/modules/student-portal/student-profile-client";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function StudentPortalProfilePage() {
  const user = await getSessionContext();
  if (!user) redirect("/student-login");
  if (user.role === "AGENT") redirect("/agent-portal");
  if (user.role !== "STUDENT") redirect("/dashboard");

  return <StudentProfileClient />;
}
