import type { UserRole } from "@prisma/client";
import type { ModuleActionRights } from "@/lib/module-access";

export interface AuthContext {
  userId: string;
  email: string;
  fullName: string;
  workTitle?: string | null;
  role: UserRole;
  organizationId?: string | null;
  organizationName?: string | null;
  organizationStatus?: string | null;
  collegeId: string | null;
  collegeName: string | null;
  collegeCode: string | null;
  /** Colleges assigned via AgentCollege or User.assignedCollegeIds (["ALL"] means all colleges) */
  assignedCollegeIds: string[];
  /** Explicit assigned sidebar module keys from DB (null = role defaults) */
  assignedModules?: string[] | null;
  /** Optional granular View/Create/Edit action flags per module */
  moduleActions?: Record<string, ModuleActionRights> | null;
  /** Computed live list of module keys accessible to this user */
  effectiveModules: string[];
  /** Smart landing route (Dashboard if assigned, else first assigned module) */
  firstAccessibleRoute: string;
  /** AgentProfile.id when role === AGENT */
  agentProfileId: string | null;
  /** Student.id when role === STUDENT */
  studentProfileId: string | null;
  sessionId: string;
}

export class TenantAccessError extends Error {
  public readonly status: number;
  constructor(message = "Forbidden: cross-college access denied", status = 403) {
    super(message);
    this.name = "TenantAccessError";
    this.status = status;
  }
}

/**
 * Returns the list of collegeIds accessible to the authenticated user,
 * or `null` when the user is SUPER_ADMIN or AGENT (Agents can browse all
 * active colleges/courses and submit referrals across any college, while
 * remaining strictly isolated to their own agentProfileId on student/lead/commission data).
 */
export function getAccessibleCollegeIds(ctx: AuthContext): string[] | null {
  if (ctx.role === "SUPER_ADMIN") return null;
  if (ctx.role === "AGENT") return null;
  if (ctx.assignedCollegeIds && ctx.assignedCollegeIds.includes("ALL")) {
    return null;
  }
  if (ctx.assignedCollegeIds && ctx.assignedCollegeIds.length > 0) {
    return ctx.assignedCollegeIds;
  }
  if (!ctx.collegeId) {
    throw new TenantAccessError("User account is not assigned to any college", 403);
  }
  return [ctx.collegeId];
}

/**
 * Fail-closed Prisma `where` fragment for any model carrying `collegeId`.
 * NEVER trusts client-provided collegeId for non-SUPER_ADMIN roles.
 */
export function buildCollegeWhere(
  ctx: AuthContext,
  requestedCollegeId?: string | null
): { collegeId?: string | { in: string[] } } {
  const allowed = getAccessibleCollegeIds(ctx);

  if (allowed === null) {
    return requestedCollegeId ? { collegeId: requestedCollegeId } : {};
  }

  if (requestedCollegeId) {
    if (!allowed.includes(requestedCollegeId)) {
      throw new TenantAccessError(
        "Forbidden: you cannot access records belonging to another college",
        403
      );
    }
    return { collegeId: requestedCollegeId };
  }

  if (allowed.length === 0) {
    return { collegeId: { in: [] } };
  }

  if (allowed.length === 1) {
    return { collegeId: allowed[0] };
  }

  return { collegeId: { in: allowed } };
}

/**
 * Enforces strict Organization-level tenant isolation.
 * SUPER_ADMIN has global access; ORG_ADMIN and all org-bound users are strictly
 * scoped to their own `ctx.organizationId`.
 */
export function assertOrganizationAccess(
  ctx: AuthContext,
  recordOrganizationId: string | null | undefined
): void {
  if (ctx.role === "SUPER_ADMIN") return;
  if (!ctx.organizationId) {
    throw new TenantAccessError(
      "Forbidden: user account is not assigned to an organization",
      403
    );
  }
  if (!recordOrganizationId || recordOrganizationId !== ctx.organizationId) {
    throw new TenantAccessError(
      "Forbidden: cross-organization access denied",
      403
    );
  }
}

/**
 * Builds a Prisma `where` filter scoping queries strictly to `ctx.organizationId`
 * for ORG_ADMIN and other non-SUPER_ADMIN users.
 */
export function buildOrganizationWhere(
  ctx: AuthContext,
  requestedOrganizationId?: string | null
): { organizationId?: string } {
  if (ctx.role === "SUPER_ADMIN") {
    return requestedOrganizationId ? { organizationId: requestedOrganizationId } : {};
  }
  if (!ctx.organizationId) {
    throw new TenantAccessError(
      "Forbidden: user account is not assigned to an organization",
      403
    );
  }
  if (requestedOrganizationId && requestedOrganizationId !== ctx.organizationId) {
    throw new TenantAccessError(
      "Forbidden: cross-organization filter denied",
      403
    );
  }
  return { organizationId: ctx.organizationId };
}

/**
 * Asserts the authenticated user may read/mutate a specific record belonging to `recordCollegeId`.
 */
export function assertCollegeAccess(
  ctx: AuthContext,
  recordCollegeId: string | null | undefined
): void {
  if (ctx.role === "SUPER_ADMIN") return;
  if (!recordCollegeId) {
    throw new TenantAccessError("Forbidden: global record requires Super Admin", 403);
  }
  const allowed = getAccessibleCollegeIds(ctx);
  if (allowed === null) return;
  if (!allowed.includes(recordCollegeId)) {
    throw new TenantAccessError(
      "Forbidden: you cannot access records belonging to another college",
      403
    );
  }
}

/**
 * Resolves the target `collegeId` for CREATE operations.
 * Non-SUPER_ADMIN roles are locked to their own collegeId.
 */
export function resolveWriteCollegeId(
  ctx: AuthContext,
  requestedCollegeId?: string | null
): string {
  if (ctx.role === "SUPER_ADMIN" || ctx.role === "AGENT") {
    if (!requestedCollegeId) {
      throw new TenantAccessError("collegeId is required", 400);
    }
    return requestedCollegeId;
  }

  if (!ctx.collegeId) {
    throw new TenantAccessError("User account is not bound to a college", 403);
  }

  if (requestedCollegeId && requestedCollegeId !== ctx.collegeId) {
    throw new TenantAccessError(
      "Forbidden: you cannot create records for another college",
      403
    );
  }

  return ctx.collegeId;
}

/**
 * For College queries (`College.id` is the tenant key itself).
 */
export function buildSelfCollegeWhere(
  ctx: AuthContext,
  requestedCollegeId?: string | null
): { id?: string | { in: string[] } } {
  const allowed = getAccessibleCollegeIds(ctx);
  if (allowed === null) {
    return requestedCollegeId ? { id: requestedCollegeId } : {};
  }
  if (requestedCollegeId) {
    if (!allowed.includes(requestedCollegeId)) {
      throw new TenantAccessError("Forbidden: cross-college access denied", 403);
    }
    return { id: requestedCollegeId };
  }
  if (allowed.length === 1) return { id: allowed[0] };
  return { id: { in: allowed } };
}

/**
 * Enforces both college isolation AND agent-own-data isolation for Leads,
 * Applications, Students, and CommissionLedger queries.
 */
export function buildAgentScopedWhere(
  ctx: AuthContext,
  requestedCollegeId?: string | null
): { collegeId?: string | { in: string[] }; agentId?: string } {
  const base = buildCollegeWhere(ctx, requestedCollegeId);
  if (ctx.role === "AGENT") {
    if (!ctx.agentProfileId) {
      throw new TenantAccessError("Agent profile is not linked to this account", 403);
    }
    return { ...base, agentId: ctx.agentProfileId };
  }
  return base;
}

/**
 * Asserts a user can access a specific lead/application/student/commission record.
 * - SUPER_ADMIN: allowed
 * - AGENT: must match assigned college AND agentProfileId
 * - STUDENT: must match college AND studentProfileId (when supplied)
 * - College staff/admins: must match collegeId
 */
export function assertRecordOwnership(
  ctx: AuthContext,
  record: {
    collegeId: string;
    agentId?: string | null;
    studentId?: string | null;
  }
): void {
  assertCollegeAccess(ctx, record.collegeId);
  if (ctx.role === "AGENT") {
    if (!ctx.agentProfileId || record.agentId !== ctx.agentProfileId) {
      throw new TenantAccessError(
        "Forbidden: agents may only access their own referrals and commissions",
        403
      );
    }
  }
  if (ctx.role === "STUDENT") {
    if (!ctx.studentProfileId || record.studentId !== ctx.studentProfileId) {
      throw new TenantAccessError(
        "Forbidden: students may only access their own records",
        403
      );
    }
  }
}

/**
 * Strictly enforces that a STUDENT user can only access their own student record.
 */
export function assertStudentSelfAccess(
  ctx: AuthContext,
  targetStudentId: string | null | undefined
): void {
  if (ctx.role === "SUPER_ADMIN") return;
  if (ctx.role !== "STUDENT") {
    throw new TenantAccessError("Forbidden: Student Portal access only", 403);
  }
  if (!ctx.studentProfileId || !targetStudentId || ctx.studentProfileId !== targetStudentId) {
    throw new TenantAccessError(
      "Forbidden: students may only access their own records",
      403
    );
  }
}
