import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  attachSessionCookie,
  createSession,
  getRequestIp,
  verifyPassword,
} from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { checkRateLimit } from "@/lib/rate-limit";
import { loginSchema } from "@/lib/validators/phase1";
import { isRoleAllowedForPortal, PORTAL_ROLE_MAP } from "@/lib/auth-portal";

export async function POST(req: NextRequest) {
  try {
    const ip = await getRequestIp();
    const rate = await checkRateLimit(`login:${ip}`, 15, 60);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many login attempts. Please wait a minute and try again." },
        { status: 429 }
      );
    }

    const body = await req.json();
    const parsed = loginSchema.parse(body);

    const user = await db.user.findUnique({
      where: { email: parsed.email },
      include: {
        college: { select: { id: true, name: true, code: true, isActive: true } },
      },
    });

    if (!user || !(await verifyPassword(parsed.password, user.passwordHash))) {
      await writeAuditLog({
        collegeId: user?.collegeId ?? null,
        actorEmail: parsed.email,
        module: "AUTH",
        action: "LOGIN_FAILED",
        entityType: "User",
        entityId: user?.id ?? "unknown",
        ipAddress: ip,
      });
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    if (!user.isActive) {
      return NextResponse.json(
        { error: "Your account has been deactivated. Contact your administrator." },
        { status: 403 }
      );
    }

    if (
      user.role !== "SUPER_ADMIN" &&
      user.role !== "AGENT" &&
      user.college &&
      !user.college.isActive
    ) {
      return NextResponse.json(
        { error: "Your college account is currently inactive." },
        { status: 403 }
      );
    }

    if (
      parsed.portalRole &&
      !isRoleAllowedForPortal(user.role, parsed.portalRole)
    ) {
      const selectedLabel = PORTAL_ROLE_MAP[parsed.portalRole].label;
      await writeAuditLog({
        collegeId: user.collegeId,
        actorUserId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        module: "AUTH",
        action: "LOGIN_ROLE_MISMATCH",
        entityType: "User",
        entityId: user.id,
        ipAddress: ip,
        newValue: { requestedPortal: parsed.portalRole, actualRole: user.role },
      });
      return NextResponse.json(
        {
          error: `This account is not authorized for the ${selectedLabel} portal. Please select the correct login role.`,
        },
        { status: 403 }
      );
    }

    const { rawToken, expiresAt } = await createSession(user.id);

    await db.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    await writeAuditLog({
      collegeId: user.collegeId,
      actorUserId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      module: "AUTH",
      action: "LOGIN_SUCCESS",
      entityType: "User",
      entityId: user.id,
      ipAddress: ip,
    });

    const res = NextResponse.json({
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        collegeId: user.collegeId,
        collegeName: user.college?.name ?? null,
        collegeCode: user.college?.code ?? null,
      },
    });
    attachSessionCookie(res, rawToken, expiresAt);
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
