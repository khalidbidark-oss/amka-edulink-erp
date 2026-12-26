import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { UsersClient } from "@/components/modules/users-client";

export const dynamic = "force-dynamic";

export default async function UsersPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  // Strictly SUPER_ADMIN only — redirect every other role back to dashboard
  if (user.role !== "SUPER_ADMIN") redirect("/dashboard");
  return <UsersClient currentUserId={user.userId} />;
}
