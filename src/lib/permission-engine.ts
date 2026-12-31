import { db } from "@/lib/db";
import { mapCollegeModulesToErpKeys } from "@/lib/college-modules";
import { getActiveCollegeSubscription } from "@/lib/college-subscriptions";
import { ensureMasterRegistryPhase3Schema, NON_RENTABLE_MODULE_CODES } from "@/lib/master-registry-bootstrap";
import {
  assertCollegeAccess,
  assertOrganizationAccess,
  assertRecordOwnership,
  TenantAccessError,
  type AuthContext,
} from "@/lib/tenant";

export const STANDARD_15_ACTIONS = [
  "view",
  "create",
  "edit",
  "delete",
  "approve",
  "reject",
  "submit",
  "verify",
  "assign",
  "export",
  "print",
  "download",
  "configure",
  "publish",
  "manage",
] as const;

export type StandardAction = (typeof STANDARD_15_ACTIONS)[number];

export interface PermissionEvalContext {
  organizationId?: string | null;
  collegeId?: string | null;
  courseId?: string | null;
  agentId?: string | null;
  studentId?: string | null;
  now?: Date;
}

export interface AssignmentRuleSnapshot {
  id: string;
  scopeLevel: "PLATFORM" | "ORGANIZATION" | "COLLEGE" | "COURSE" | "ROLE" | "USER" | string;
  organizationId?: string | null;
  collegeId?: string | null;
  courseId?: string | null;
  targetRole?: string | null;
  targetUserId?: string | null;
  allowedActions: string[];
  deniedActions: string[];
  status: string;
  startsAt?: Date | string | null;
  expiresAt?: Date | string | null;
}

export interface ModuleSnapshot {
  code: string;
  status: string;
  isRentableToColleges: boolean;
}

export interface PermissionEvalResult {
  allowed: boolean;
  reason: string;
  trace: string[];
}

function normalizeActions(raw: unknown): Set<string> {
  if (!Array.isArray(raw)) return new Set();
  return new Set(
    raw
      .map((x) => String(x ?? "").trim().toLowerCase())
      .filter((x) => (STANDARD_15_ACTIONS as readonly string[]).includes(x))
  );
}

function isAssignmentCurrentlyActive(rule: AssignmentRuleSnapshot, now: Date): boolean {
  if (String(rule.status).toUpperCase() !== "ACTIVE") return false;
  if (rule.startsAt && new Date(rule.startsAt) > now) return false;
  if (rule.expiresAt && new Date(rule.expiresAt) < now) return false;
  return true;
}

function matchesAssignmentScope(
  rule: AssignmentRuleSnapshot,
  user: AuthContext,
  context: PermissionEvalContext
): boolean {
  switch (String(rule.scopeLevel).toUpperCase()) {
    case "PLATFORM":
      return true;
    case "ORGANIZATION":
      return Boolean(rule.organizationId && rule.organizationId === (context.organizationId ?? user.organizationId));
    case "COLLEGE":
      return Boolean(rule.collegeId && rule.collegeId === (context.collegeId ?? user.collegeId));
    case "COURSE":
      return Boolean(rule.courseId && context.courseId && rule.courseId === context.courseId);
    case "ROLE":
      return Boolean(rule.targetRole && rule.targetRole.toUpperCase() === String(user.role).toUpperCase());
    case "USER":
      return Boolean(rule.targetUserId && rule.targetUserId === user.userId);
    default:
      return false;
  }
}

/**
 * Pure deterministic RBAC + ABAC permission evaluator.
 * Child scopes can NEVER exceed parent restrictions; explicit `deniedActions` always win.
 */
export function evaluatePermissionSnapshot(params: {
  user: AuthContext;
  moduleCode: string;
  action: StandardAction;
  moduleMeta?: ModuleSnapshot | null;
  assignments?: AssignmentRuleSnapshot[];
  collegeSubscriptionLocked?: boolean;
  collegeSubscribedErpModules?: string[] | null;
  context?: PermissionEvalContext;
}): PermissionEvalResult {
  const {
    user,
    moduleCode,
    action,
    moduleMeta,
    assignments = [],
    collegeSubscriptionLocked = false,
    collegeSubscribedErpModules = null,
    context = {},
  } = params;

  const trace: string[] = [];
  const roleUpper = String(user.role ?? "").trim().toUpperCase();
  const normalizedModule = String(moduleCode ?? "").trim().toLowerCase();
  const normalizedAction = String(action ?? "").trim().toLowerCase();
  const now = context.now ?? new Date();

  if (!user.userId) {
    return { allowed: false, reason: "Unauthenticated user", trace: ["DENY: no userId"] };
  }

  // SUPER_ADMIN retains unrestricted platform control
  if (roleUpper === "SUPER_ADMIN") {
    trace.push("ALLOW: SUPER_ADMIN unrestricted platform control");
    return { allowed: true, reason: "SUPER_ADMIN", trace };
  }

  // 1. Organization & College Subscription gate
  if (String(user.organizationStatus ?? "").toUpperCase() === "SUSPENDED") {
    return {
      allowed: false,
      reason: "Organization is suspended",
      trace: ["DENY: organizationStatus === SUSPENDED"],
    };
  }
  if (collegeSubscriptionLocked) {
    return {
      allowed: false,
      reason: "College subscription is locked/suspended",
      trace: ["DENY: collegeSubscriptionLocked"],
    };
  }

  // 2. Module lifecycle status gate
  if (moduleMeta && String(moduleMeta.status).toUpperCase() !== "PUBLISHED") {
    return {
      allowed: false,
      reason: `Module '${normalizedModule}' is ${moduleMeta.status} (not PUBLISHED)`,
      trace: [`DENY: module status ${moduleMeta.status}`],
    };
  }

  // 3. Non-rentable platform/HQ module protection
  const isPlatformOnlyModule =
    NON_RENTABLE_MODULE_CODES.has(normalizedModule) ||
    (moduleMeta ? !moduleMeta.isRentableToColleges : false);

  if (isPlatformOnlyModule) {
    // Only AMKA HQ non-college/non-org-admin staff explicitly granted "agents" may see agents;
    // ORG_ADMIN, rented colleges, AGENT, STUDENT can never access platform-only modules.
    const isRentedCollege = Boolean(collegeSubscribedErpModules !== null);
    if (
      normalizedModule !== "agents" ||
      isRentedCollege ||
      roleUpper === "ORG_ADMIN" ||
      roleUpper === "AGENT" ||
      roleUpper === "STUDENT"
    ) {
      return {
        allowed: false,
        reason: `Module '${normalizedModule}' is restricted to AMKA EduLink HQ`,
        trace: ["DENY: non-rentable platform module"],
      };
    }
  }

  // 4. Rented College Subscription module check (parent restriction)
  if (collegeSubscribedErpModules !== null) {
    const subSet = new Set(collegeSubscribedErpModules);
    if (!subSet.has(normalizedModule)) {
      return {
        allowed: false,
        reason: `Module '${normalizedModule}' is not included in college subscription plan`,
        trace: ["DENY: excluded from CollegeSubscription"],
      };
    }
    trace.push("PASS: included in CollegeSubscription");
  }

  // 5. Hierarchical ModuleAssignment evaluation
  const matchingRules = assignments.filter((r) => matchesAssignmentScope(r, user, context));
  const activeRules = matchingRules.filter((r) => isAssignmentCurrentlyActive(r, now));
  const inactiveRules = matchingRules.filter((r) => !isAssignmentCurrentlyActive(r, now));

  if (matchingRules.length > 0 && activeRules.length === 0 && inactiveRules.length > 0) {
    return {
      allowed: false,
      reason: "Module assignment is suspended, revoked, or outside active date window",
      trace: ["DENY: matching assignment rules inactive/expired"],
    };
  }

  if (activeRules.length > 0) {
    // Check explicit denials across any matching hierarchy rule (parent/explicit deny wins)
    for (const rule of activeRules) {
      const denied = normalizeActions(rule.deniedActions);
      if (denied.has(normalizedAction)) {
        return {
          allowed: false,
          reason: `Action '${normalizedAction}' explicitly denied at ${rule.scopeLevel} level`,
          trace: [`DENY: explicit deny at ${rule.scopeLevel} (${rule.id})`],
        };
      }
    }

    // Precedence order: parent restrictions constrain child grants
    const hierarchyOrder = ["PLATFORM", "ORGANIZATION", "COLLEGE", "COURSE", "ROLE", "USER"];
    for (const level of hierarchyOrder) {
      const levelRules = activeRules.filter((r) => r.scopeLevel.toUpperCase() === level);
      if (levelRules.length > 0) {
        const unionAllowed = new Set<string>();
        for (const lr of levelRules) {
          for (const a of normalizeActions(lr.allowedActions)) unionAllowed.add(a);
        }
        if (!unionAllowed.has(normalizedAction) && !unionAllowed.has("manage")) {
          return {
            allowed: false,
            reason: `Action '${normalizedAction}' not permitted at ${level} scope`,
            trace: [`DENY: ${level} scope lacks '${normalizedAction}'`],
          };
        }
        trace.push(`PASS: ${level} scope allows '${normalizedAction}'`);
      }
    }
  } else {
    // Backward-compatible baseline check via effectiveModules + legacy moduleActions
    const effective = new Set(user.effectiveModules ?? []);
    if (!effective.has(normalizedModule)) {
      return {
        allowed: false,
        reason: `Module '${normalizedModule}' is not assigned to user`,
        trace: ["DENY: not in user.effectiveModules"],
      };
    }
    const legacyRights = user.moduleActions?.[normalizedModule];
    if (legacyRights) {
      if (normalizedAction === "view" && !legacyRights.view) {
        return { allowed: false, reason: "View right disabled", trace: ["DENY: legacy view=false"] };
      }
      if (normalizedAction === "create" && !legacyRights.create) {
        return { allowed: false, reason: "Create right disabled", trace: ["DENY: legacy create=false"] };
      }
      if (normalizedAction === "edit" && !legacyRights.edit) {
        return { allowed: false, reason: "Edit right disabled", trace: ["DENY: legacy edit=false"] };
      }
    }
    trace.push("PASS: baseline effectiveModules & legacy moduleActions");
  }

  // 6. Record-level scope check
  try {
    if (context.organizationId) {
      assertOrganizationAccess(user, context.organizationId);
      trace.push("PASS: organization scope verified");
    }
    if (context.collegeId) {
      assertCollegeAccess(user, context.collegeId);
      trace.push("PASS: college scope verified");
    }
    if (context.agentId || context.studentId) {
      assertRecordOwnership(user, {
        collegeId: context.collegeId ?? user.collegeId ?? "",
        agentId: context.agentId,
        studentId: context.studentId,
      });
      trace.push("PASS: record ownership verified");
    }
  } catch (err) {
    return {
      allowed: false,
      reason: err instanceof Error ? err.message : "Record scope denied",
      trace: [`DENY: record scope (${err instanceof Error ? err.message : "forbidden"})`],
    };
  }

  return { allowed: true, reason: "Allowed", trace };
}

/**
 * Live DB-backed RBAC + ABAC permission evaluator.
 */
export async function evaluatePermission(
  user: AuthContext,
  moduleCode: string,
  action: StandardAction,
  context: PermissionEvalContext = {}
): Promise<PermissionEvalResult> {
  if (String(user.role).toUpperCase() === "SUPER_ADMIN") {
    return {
      allowed: true,
      reason: "SUPER_ADMIN",
      trace: ["ALLOW: SUPER_ADMIN unrestricted platform control"],
    };
  }

  await ensureMasterRegistryPhase3Schema();

  const mod = await db.moduleRegistry.findUnique({
    where: { code: moduleCode },
    include: {
      assignments: {
        where: { status: { in: ["ACTIVE", "SUSPENDED", "REVOKED", "EXPIRED"] } },
      },
    },
  });

  let subLocked = false;
  let subErpModules: string[] | null = null;
  if (user.collegeId && user.role !== "AGENT") {
    const sub = await getActiveCollegeSubscription(user.collegeId);
    if (sub?.hasSubscription) {
      subLocked = sub.isLocked;
      subErpModules = mapCollegeModulesToErpKeys(sub.enabledCollegeModules);
    }
  }

  return evaluatePermissionSnapshot({
    user,
    moduleCode,
    action,
    moduleMeta: mod
      ? {
          code: mod.code,
          status: mod.status,
          isRentableToColleges: mod.isRentableToColleges,
        }
      : null,
    assignments: (mod?.assignments ?? []).map((a) => ({
      id: a.id,
      scopeLevel: a.scopeLevel,
      organizationId: a.organizationId,
      collegeId: a.collegeId,
      courseId: a.courseId,
      targetRole: a.targetRole,
      targetUserId: a.targetUserId,
      allowedActions: Array.isArray(a.allowedActionsJson)
        ? (a.allowedActionsJson as string[])
        : [],
      deniedActions: Array.isArray(a.deniedActionsJson)
        ? (a.deniedActionsJson as string[])
        : [],
      status: a.status,
      startsAt: a.startsAt,
      expiresAt: a.expiresAt,
    })),
    collegeSubscriptionLocked: subLocked,
    collegeSubscribedErpModules: subErpModules,
    context,
  });
}

export async function requireModuleActionPermission(
  user: AuthContext,
  moduleCode: string,
  action: StandardAction,
  context: PermissionEvalContext = {}
): Promise<void> {
  const result = await evaluatePermission(user, moduleCode, action, context);
  if (!result.allowed) {
    throw new TenantAccessError(result.reason, 403);
  }
}
