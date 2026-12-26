import { redirect } from "next/navigation";
import { AgentEnquiryStatus, LeadSource } from "@prisma/client";
import { db } from "@/lib/db";
import { getSessionContext } from "@/lib/auth";
import { AppShell } from "@/components/layout/app-shell";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getSessionContext().catch(() => null);
  if (!user) {
    redirect("/login");
  }
  const canReviewApprovals = ["SUPER_ADMIN", "COLLEGE_ADMIN", "ADMISSION_STAFF"].includes(
    user.role
  );
  const [logoSetting, pendingStudents, pendingAgents] = await Promise.all([
    db.siteSetting
      .findUnique({ where: { key: "custom_logo" }, select: { updatedAt: true } })
      .catch(() => null),
    canReviewApprovals
      ? db.lead
          .count({
            where: {
              source: LeadSource.WEBSITE,
              approvalStatus: "PENDING",
              ...(user.role !== "SUPER_ADMIN" && user.collegeId
                ? { collegeId: user.collegeId }
                : {}),
            },
          })
          .catch(() => 0)
      : Promise.resolve(0),
    canReviewApprovals
      ? db.agentEnquiry
          .count({ where: { status: AgentEnquiryStatus.PENDING } })
          .catch(() => 0)
      : Promise.resolve(0),
  ]);
  const customLogoUrl = logoSetting
    ? `/api/public/media/site-logo?v=${logoSetting.updatedAt.getTime()}`
    : null;
  return (
    <AppShell
      user={user}
      customLogoUrl={customLogoUrl}
      initialPendingApprovals={pendingStudents + pendingAgents}
    >
      {children}
    </AppShell>
  );
}
