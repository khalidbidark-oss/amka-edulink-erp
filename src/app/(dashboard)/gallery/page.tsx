import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSessionContext } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { GalleryClient } from "@/components/modules/gallery-client";

export const dynamic = "force-dynamic";

export default async function GalleryPage() {
  const user = await getSessionContext();
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "gallery:read")) redirect("/dashboard");

  const colleges = await db.college.findMany({
    where: { isActive: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true, code: true },
  });

  return (
    <GalleryClient
      colleges={colleges}
      canManage={hasPermission(user.role, "gallery:manage")}
    />
  );
}
