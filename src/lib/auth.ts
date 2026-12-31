import bcrypt from "bcryptjs";
import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ensureAuditLog2026Schema } from "@/lib/audit";
import { ensureMultiOrgPhase2Schema } from "@/lib/org-bootstrap";
import { generateOpaqueToken, hashToken } from "@/lib/crypto";
import { hasPermission, type Permission } from "@/lib/rbac";
import {
  getFirstAccessibleRoute,
  permissionToModuleKey,
  resolveEffectiveModules,
  sanitizeAssignedCollegeIds,
  sanitizeAssignedModules,
  sanitizeModuleActions,
} from "@/lib/module-access";
import { requireModuleAccess } from "@/lib/module-guard";
import { TenantAccessError, type AuthContext } from "@/lib/tenant";

export const SESSION_COOKIE_NAME = "amka_session";
const SESSION_TTL_DAYS = 7;

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 12);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export async function getRequestIp(): Promise<string> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() ?? "unknown";
  return h.get("x-real-ip") ?? "unknown";
}

export async function getRequestUserAgent(): Promise<string> {
  const h = await headers();
  return (h.get("user-agent") ?? "unknown").slice(0, 255);
}

export async function createSession(userId: string): Promise<{
  rawToken: string;
  expiresAt: Date;
}> {
  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
  const ipAddress = await getRequestIp();
  const userAgent = await getRequestUserAgent();

  await db.session.create({
    data: {
      userId,
      tokenHash,
      expiresAt,
      ipAddress,
      userAgent,
    },
  });

  return { rawToken, expiresAt };
}

export function attachSessionCookie(
  res: NextResponse,
  rawToken: string,
  expiresAt: Date
): void {
  res.cookies.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export async function revokeCurrentSession(): Promise<void> {
  const store = await cookies();
  const raw = store.get(SESSION_COOKIE_NAME)?.value;
  if (!raw) return;
  const tokenHash = hashToken(raw);
  await db.session.deleteMany({ where: { tokenHash } }).catch(() => undefined);
}

export async function revokeAllUserSessions(userId: string): Promise<void> {
  await db.session.deleteMany({ where: { userId } }).catch(() => undefined);
}

export async function getSessionContext(): Promise<AuthContext | null> {
  const store = await cookies();
  const raw = store.get(SESSION_COOKIE_NAME)?.value;
  if (!raw) return null;

  await Promise.all([
    ensureAuditLog2026Schema(),
    ensureMultiOrgPhase2Schema(),
  ]);

  const tokenHash = hashToken(raw);

  const session = await db.session.findUnique({
    where: { tokenHash },
    include: {
      user: {
        include: {
          organization: {
            select: {
              id: true,
              name: true,
              status: true,
              colleges: { where: { isActive: true }, select: { id: true } },
            },
          },
          college: { select: { id: true, name: true, code: true, isActive: true } },
          agentColleges: {
            where: { isActive: true },
            select: { collegeId: true },
          },
          agentProfile: { select: { id: true } },
          studentProfile: { select: { id: true } },
        },
      },
    },
  });

  if (!session) return null;
  if (session.expiresAt <= new Date()) {
    await db.session.delete({ where: { id: session.id } }).catch(() => undefined);
    return null;
  }

  if (!session.user.isActive) return null;

  if (
    session.user.role !== "SUPER_ADMIN" &&
    session.user.role !== "AGENT" &&
    session.user.college &&
    !session.user.college.isActive
  ) {
    return null;
  }

  const explicitAssignedModules = sanitizeAssignedModules(session.user.assignedModules);
  const moduleActions = sanitizeModuleActions(session.user.moduleActions);
  const effectiveModules = resolveEffectiveModules(
    session.user.role,
    explicitAssignedModules
  );
  const firstAccessibleRoute = getFirstAccessibleRoute(
    session.user.role,
    effectiveModules
  );

  const explicitCollegeIds = sanitizeAssignedCollegeIds(session.user.assignedCollegeIds);
  const orgCollegeIds =
    session.user.role === "ORG_ADMIN" && session.user.organization?.colleges
      ? session.user.organization.colleges.map((c) => c.id)
      : [];
  const mergedCollegeIds =
    session.user.role === "ORG_ADMIN"
      ? orgCollegeIds.length > 0
        ? orgCollegeIds
        : ["__org_no_colleges__"]
      : explicitCollegeIds.length > 0
        ? explicitCollegeIds
        : session.user.agentColleges.length > 0
          ? session.user.agentColleges.map((ac) => ac.collegeId)
          : session.user.collegeId
            ? [session.user.collegeId]
            : [];

  return {
    userId: session.user.id,
    email: session.user.email,
    fullName: session.user.fullName,
    workTitle: session.user.workTitle ?? null,
    role: session.user.role,
    organizationId: session.user.organizationId ?? session.user.organization?.id ?? null,
    organizationName: session.user.organization?.name ?? null,
    organizationStatus: session.user.organization?.status ?? null,
    collegeId: session.user.collegeId,
    collegeName: session.user.college?.name ?? null,
    collegeCode: session.user.college?.code ?? null,
    assignedCollegeIds: mergedCollegeIds,
    assignedModules: explicitAssignedModules,
    moduleActions,
    effectiveModules,
    firstAccessibleRoute,
    agentProfileId: session.user.agentProfile?.id ?? null,
    studentProfileId: session.user.studentProfile?.id ?? null,
    sessionId: session.id,
  };
}

export class AuthError extends Error {
  public readonly status: number;
  constructor(message = "Authentication required", status = 401) {
    super(message);
    this.name = "AuthError";
    this.status = status;
  }
}

export async function requireAuth(): Promise<AuthContext> {
  const ctx = await getSessionContext();
  if (!ctx) {
    throw new AuthError("Please sign in to continue", 401);
  }
  return ctx;
}

export async function requirePermission(permission: Permission): Promise<AuthContext> {
  const ctx = await requireAuth();
  if (String(ctx.role ?? "").trim().toUpperCase() === "SUPER_ADMIN") {
    return ctx;
  }

  // When Super Admin explicitly customized assigned_modules for this worker,
  // enforce module access & View-Only vs View & Work flags directly!
  if (ctx.assignedModules !== null && ctx.assignedModules !== undefined) {
    const mapped = permissionToModuleKey(permission);
    if (mapped) {
      requireModuleAccess(ctx, mapped.moduleKey, mapped.action);
      return ctx;
    }
  }

  if (!hasPermission(ctx.role, permission)) {
    throw new TenantAccessError(
      `Forbidden: role '${ctx.role}' lacks permission '${permission}'`,
      403
    );
  }
  return ctx;
}
