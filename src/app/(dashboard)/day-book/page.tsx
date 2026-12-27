import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { DayBookClient } from "@/components/modules/day-book-client";

export const dynamic = "force-dynamic";

export default async function DayBookPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  const isSuperAdmin = String(user.role).toUpperCase() === "SUPER_ADMIN";
  if (!isSuperAdmin && !hasPermission(user.role, "daybook:read")) {
    redirect("/dashboard");
  }

  const canVerify = isSuperAdmin || hasPermission(user.role, "daybook:verify");
  const books = canVerify
    ? await db.accountBook.findMany({
        where: { isActive: true },
        orderBy: [{ isDefault: "desc" }, { name: "asc" }],
        include: { college: { select: { name: true, code: true } } },
      })
    : [];

  return (
    <DayBookClient
      isSuperAdmin={isSuperAdmin}
      canWrite={isSuperAdmin || hasPermission(user.role, "daybook:write")}
      canVerify={canVerify}
      role={user.role}
      accountBooks={books.map((b) => ({
        id: b.id,
        name: b.name,
        bookType: b.bookType,
        label: b.isTrustHq
          ? `${b.name} — AMKA EduLink HQ`
          : `${b.name} — ${b.college.name}`,
      }))}
    />
  );
}
