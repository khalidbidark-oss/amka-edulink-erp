import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { getActiveCollegeSubscription } from "@/lib/college-subscriptions";
import { TenantAccessError, type AuthContext } from "@/lib/tenant";

export interface StudentPortalContext {
  auth: AuthContext;
  studentId: string;
  collegeId: string;
  enabledCollegeModules: string[] | null;
  subscriptionLocked: boolean;
  lockReason: string | null;
}

/**
 * Resolves the authenticated STUDENT's own studentId strictly from DB session.
 * Never trusts query/body studentId parameters.
 */
export async function requireStudentPortalContext(): Promise<StudentPortalContext> {
  const ctx = await requireAuth();
  if (String(ctx.role).toUpperCase() !== "STUDENT") {
    throw new TenantAccessError("Forbidden: Student Portal access only", 403);
  }
  if (!ctx.studentProfileId) {
    throw new TenantAccessError("Student profile not linked to this account", 403);
  }

  const student = await db.student.findUnique({
    where: { id: ctx.studentProfileId },
    select: { id: true, collegeId: true },
  });
  if (!student) {
    throw new TenantAccessError("Student record not found", 404);
  }

  const sub = await getActiveCollegeSubscription(student.collegeId);
  const subscriptionLocked = Boolean(sub?.hasSubscription && sub.isLocked);
  const enabledCollegeModules =
    sub?.hasSubscription && sub.enabledCollegeModules.length > 0
      ? sub.enabledCollegeModules
      : null;

  return {
    auth: ctx,
    studentId: student.id,
    collegeId: student.collegeId,
    enabledCollegeModules,
    subscriptionLocked,
    lockReason: sub?.lockReason ?? null,
  };
}
