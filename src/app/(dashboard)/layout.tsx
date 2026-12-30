import { redirect } from "next/navigation";
import { AgentEnquiryStatus, LeadSource } from "@prisma/client";
import { db } from "@/lib/db";
import { getSessionContext } from "@/lib/auth";
import { getPublicSiteSettings } from "@/lib/site-settings";
import { AppShell } from "@/components/layout/app-shell";

export const dynamic = "force-dynamic";
export const revalidate = 0;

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
  const [siteSettings, pendingStudents, pendingAgents] = await Promise.all([
    getPublicSiteSettings(),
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
  return (
    <AppShell
      user={user}
      customLogoUrl={siteSettings.logoLightUrl}
      brandName={siteSettings.brandName}
      primaryColor={siteSettings.primaryColor}
      initialPendingApprovals={pendingStudents + pendingAgents}
    >
      {children}
    </AppShell>
  );
}
