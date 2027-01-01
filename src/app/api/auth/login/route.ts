import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  attachSessionCookie,
  createSession,
  getRequestIp,
  revokeCurrentSession,
  verifyPassword,
} from "@/lib/auth";
import { writeAuditLog, ensureAuditLog2026Schema } from "@/lib/audit";
import { ensureMultiOrgPhase2Schema } from "@/lib/org-bootstrap";
import { ensurePhase5Engines2026Schema } from "@/lib/phase5-bootstrap";
import { handleApiError } from "@/lib/api-response";
import { generateNumericOtp, generateOpaqueToken, hashToken } from "@/lib/crypto";
import { sendTwoFactorOtpEmail } from "@/lib/mailer";
import { checkRateLimit } from "@/lib/rate-limit";
import { loginSchema } from "@/lib/validators/phase1";
import { isRoleAllowedForPortal, PORTAL_ROLE_MAP } from "@/lib/auth-portal";
import { validateCollegePortalUser } from "@/lib/college-portal-guard";
import { getActiveCollegeSubscription } from "@/lib/college-subscriptions";
import {
  getFirstAccessibleRoute,
  resolveEffectiveModules,
} from "@/lib/module-access";
import {
  attachPending2FaCookie,
  hashEmailOtpChallengeKey,
  hashTotpChallengeToken,
  maskEmail,
  PENDING_2FA_TTL_MINUTES,
  TRUSTED_DEVICE_COOKIE_NAME,
} from "@/lib/two-factor";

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

    await Promise.all([
      ensureAuditLog2026Schema(),
      ensureMultiOrgPhase2Schema(),
      ensurePhase5Engines2026Schema(),
    ]);

    const body = await req.json();
    const parsed = loginSchema.parse(body);
    const rawIdentifier = (parsed.identifier || parsed.email || "").trim();
    const normalizedEmail = rawIdentifier.toLowerCase();
    const portalScope = parsed.portalScope || "EDULINK";

    const userInclude = {
      college: { select: { id: true, name: true, code: true, isActive: true } },
      agentProfile: {
        select: { id: true, agentCode: true, agencyName: true, status: true, isActive: true },
      },
      twoFaSetting: {
        select: {
          twoFaEnabled: true,
          twoFaMethod: true,
        },
      },
    } as const;

    let user = await db.user.findUnique({
      where: { email: normalizedEmail },
      include: userInclude,
    });

    if (!user && portalScope === "AGENT") {
      const agent = await db.agentProfile.findFirst({
        where: { agentCode: { equals: rawIdentifier, mode: "insensitive" } },
        select: { userId: true },
      });
      if (agent) {
        user = await db.user.findUnique({
          where: { id: agent.userId },
          include: userInclude,
        });
      }
    }

    if (!user && portalScope === "STUDENT") {
      const student = await db.student.findFirst({
        where: { enrollmentNo: { equals: rawIdentifier, mode: "insensitive" } },
        select: { userId: true },
      });
      if (student?.userId) {
        user = await db.user.findUnique({
          where: { id: student.userId },
          include: userInclude,
        });
      }
    }

    if (!user || !(await verifyPassword(parsed.password, user.passwordHash))) {
      await writeAuditLog({
        collegeId: user?.collegeId ?? null,
        actorEmail: normalizedEmail,
        module: "AUTH",
        action: "LOGIN_FAILED",
        entityType: "User",
        entityId: user?.id ?? "unknown",
        ipAddress: ip,
      });
      return NextResponse.json(
        { error: "Invalid credentials. Please check your email / ID and password." },
        { status: 401 }
      );
    }

    if (portalScope === "AGENT" && user.role !== "AGENT") {
      return NextResponse.json(
        { error: "This login is strictly for registered Agents. Please use AMKA EduLink Login or Student Login." },
        { status: 403 }
      );
    }
    if (portalScope === "STUDENT" && user.role !== "STUDENT") {
      return NextResponse.json(
        { error: "This login is strictly for enrolled Students. Please use Agent Login or AMKA EduLink Login." },
        { status: 403 }
      );
    }
    if (portalScope === "EDULINK" && (user.role === "AGENT" || user.role === "STUDENT")) {
      return NextResponse.json(
        { error: "Please use Agent Login or Student Login from the homepage." },
        { status: 403 }
      );
    }
    if (portalScope === "COLLEGE") {
      const check = validateCollegePortalUser({
        role: user.role,
        collegeId: user.collegeId,
        college: user.college,
      });
      if (!check.allowed) {
        return NextResponse.json({ error: check.error }, { status: 403 });
      }
      const sub = await getActiveCollegeSubscription(user.collegeId);
      if (sub?.isLocked) {
        return NextResponse.json(
          {
            error:
              sub.lockReason ||
              `College ERP Subscription is ${sub.subscriptionStatus}. Please contact AMKA EduLink HQ.`,
          },
          { status: 403 }
        );
      }
    }

    if (!user.isActive) {
      return NextResponse.json(
        { error: "Your account has been deactivated. Contact your administrator." },
        { status: 403 }
      );
    }

    if (
      user.role === "AGENT" &&
      (!user.agentProfile || !user.agentProfile.isActive || user.agentProfile.status !== "ACTIVE")
    ) {
      return NextResponse.json(
        { error: "Your partner agent account is currently suspended or inactive." },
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

    if (parsed.selectedUserId) {
      if (user.id !== parsed.selectedUserId || !user.showInLoginDropdown) {
        await writeAuditLog({
          collegeId: user.collegeId,
          actorUserId: user.id,
          actorEmail: user.email,
          actorRole: user.role,
          module: "AUTH",
          action: "LOGIN_ACCOUNT_MISMATCH",
          entityType: "User",
          entityId: user.id,
          ipAddress: ip,
          newValue: { selectedUserId: parsed.selectedUserId },
        });
        return NextResponse.json(
          { error: "Selected account/role does not match these credentials." },
          { status: 403 }
        );
      }
    } else if (parsed.selectedRole) {
      if (user.role !== parsed.selectedRole || !user.showInLoginDropdown) {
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
          newValue: { selectedRole: parsed.selectedRole, actualRole: user.role },
        });
        return NextResponse.json(
          { error: "Selected account/role does not match these credentials." },
          { status: 403 }
        );
      }
    } else if (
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

    // Check Optional 2-Step Verification (2FA)
    if (user.twoFaSetting?.twoFaEnabled) {
      const cookieStore = await cookies();
      const trustedRaw = cookieStore.get(TRUSTED_DEVICE_COOKIE_NAME)?.value ?? null;
      let trustedBypass = false;

      if (trustedRaw) {
        const trustedHash = hashToken(trustedRaw);
        const device = await db.userTrustedDevice.findFirst({
          where: {
            userId: user.id,
            deviceTokenHash: trustedHash,
            expiresAt: { gt: new Date() },
          },
        });
        if (device) {
          trustedBypass = true;
          await db.userTrustedDevice.update({
            where: { id: device.id },
            data: { lastUsedAt: new Date(), ipAddress: ip },
          });
        }
      }

      if (!trustedBypass) {
        const rawToken = generateOpaqueToken(32);
        const expiresAt = new Date(Date.now() + PENDING_2FA_TTL_MINUTES * 60 * 1000);
        const method = user.twoFaSetting.twoFaMethod;

        let challengeId: string;
        if (method === "EMAIL_OTP") {
          const otp = generateNumericOtp(6);
          const created = await db.emailOtpChallenge.create({
            data: {
              userId: user.id,
              otpHash: hashEmailOtpChallengeKey(rawToken, otp),
              expiresAt,
            },
          });
          challengeId = created.id;
          await sendTwoFactorOtpEmail({
            to: user.email,
            fullName: user.fullName,
            otp,
            expiresMinutes: PENDING_2FA_TTL_MINUTES,
          });
        } else {
          const created = await db.emailOtpChallenge.create({
            data: {
              userId: user.id,
              otpHash: hashTotpChallengeToken(rawToken),
              expiresAt,
            },
          });
          challengeId = created.id;
        }

        // Bind exact method + challengeId + rawToken inside HttpOnly pending cookie
        const cookiePayload = `${method}:${challengeId}:${rawToken}`;
        const res = NextResponse.json({
          requiresTwoFactor: true,
          method,
          maskedEmail: maskEmail(user.email),
          expiresInSeconds: PENDING_2FA_TTL_MINUTES * 60,
        });
        attachPending2FaCookie(res, cookiePayload, expiresAt);
        return res;
      }
    }

    await revokeCurrentSession().catch(() => undefined);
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
      newValue: user.twoFaSetting?.twoFaEnabled ? { viaTrustedDevice: true } : undefined,
      ipAddress: ip,
    });

    const effectiveModules = resolveEffectiveModules(user.role, user.assignedModules);
    const redirectTo = getFirstAccessibleRoute(user.role, effectiveModules);

    const res = NextResponse.json({
      redirectTo,
      user: {
        id: user.id,
        fullName: user.fullName,
        workTitle: user.workTitle ?? null,
        email: user.email,
        role: user.role,
        collegeId: user.collegeId,
        collegeName: user.college?.name ?? null,
        collegeCode: user.college?.code ?? null,
        effectiveModules,
        firstAccessibleRoute: redirectTo,
      },
    });
    attachSessionCookie(res, rawToken, expiresAt);
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
