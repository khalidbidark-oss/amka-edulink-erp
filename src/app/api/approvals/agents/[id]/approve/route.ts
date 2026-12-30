import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { AgentEnquiryStatus, Prisma, UserRole } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, hashPassword, requirePermission } from "@/lib/auth";
import { encryptPasswordVault } from "@/lib/crypto";
import { generateNextAgentCode } from "@/lib/agent-code";
import { ensureAgentMouForAgent } from "@/lib/agent-fixed-rates";
import { handleApiError } from "@/lib/api-response";

export const dynamic = "force-dynamic";

const approveAgentSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required").max(120),
  agencyName: z.string().trim().min(2, "Agency name is required").max(140),
  phone: z.string().trim().min(8, "Phone number is required").max(20),
  email: z.string().trim().toLowerCase().email("Valid email is required"),
  password: z
    .string()
    .min(8, "Temporary password must be at least 8 characters")
    .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
    .regex(/[0-9]/, "Password must contain at least one number"),
});

/**
 * POST /api/approvals/agents/[id]/approve
 * SUPER_ADMIN only (or College Admin with agents:manage) — atomically creates multi-college
 * Agent login (password hash + AES-256-GCM vault + unique AGT-XXXX + selected courses),
 * marks AgentEnquiry APPROVED, and logs in Audit Logs.
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("agents:manage");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    if (!isSuperAdmin && ctx.role !== UserRole.COLLEGE_ADMIN) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await context.params;
    const body = await req.json();
    const parsed = approveAgentSchema.parse(body);
    const ipAddress = await getRequestIp();

    const enquiry = await db.agentEnquiry.findUnique({ where: { id } });
    if (!enquiry) {
      return NextResponse.json({ error: "Agent registration request not found." }, { status: 404 });
    }
    if (enquiry.status === AgentEnquiryStatus.APPROVED || enquiry.approvedAgentId) {
      return NextResponse.json(
        { error: "This agent registration request is already approved." },
        { status: 409 }
      );
    }

    const existingEmail = await db.user.findUnique({
      where: { email: parsed.email },
      select: { id: true },
    });
    if (existingEmail) {
      return NextResponse.json(
        { error: `A user login with email "${parsed.email}" already exists.` },
        { status: 409 }
      );
    }

    const passwordHash = await hashPassword(parsed.password);
    const encryptedPassword = encryptPasswordVault(parsed.password);
    const cityParts = enquiry.cityState.split(",").map((s) => s.trim());
    const city = cityParts[0] || null;
    const state = cityParts.slice(1).join(", ") || null;

    let created: {
      agentCode: string;
      agentId: string;
      email: string;
      fullName: string;
      agencyName: string;
    } | null = null;

    for (let attempt = 1; attempt <= 5; attempt++) {
      try {
        created = await db.$transaction(
          async (tx) => {
            const agentCode = await generateNextAgentCode(tx);

            const user = await tx.user.create({
              data: {
                fullName: parsed.fullName,
                email: parsed.email,
                phone: parsed.phone,
                passwordHash,
                encryptedPassword,
                role: UserRole.AGENT,
                collegeId: null, // Multi-college unrestricted Agent
                department: "Partner Network",
              },
              select: { id: true, email: true, fullName: true },
            });

            const profile = await tx.agentProfile.create({
              data: {
                userId: user.id,
                agentCode,
                agencyName: parsed.agencyName,
                city,
                state,
                interestedCourseIds: enquiry.courseIds ?? [],
                interestedCourseNames: enquiry.courseNames ?? [],
              },
              select: { id: true, agentCode: true, agencyName: true },
            });

            await tx.agentEnquiry.update({
              where: { id },
              data: {
                status: AgentEnquiryStatus.APPROVED,
                approvedAgentId: profile.id,
                rejectionReason: null,
                reviewedById: ctx.userId,
                reviewedAt: new Date(),
              },
            });

            await tx.auditLog.create({
              data: {
                collegeId: null,
                actorUserId: ctx.userId,
                actorEmail: ctx.email,
                actorRole: ctx.role,
                module: "APPROVALS",
                action: "APPROVE_AGENT_REGISTRATION",
                entityType: "AgentEnquiry",
                entityId: id,
                newValue: {
                  referenceNo: enquiry.referenceNo,
                  agentId: profile.id,
                  agentCode,
                  email: user.email,
                  agencyName: profile.agencyName,
                  selectedCourses: enquiry.courseNames,
                } as Prisma.InputJsonValue,
                ipAddress,
              },
            });

            return {
              agentCode,
              agentId: profile.id,
              email: user.email,
              fullName: user.fullName,
              agencyName: profile.agencyName,
            };
          },
          { maxWait: 10000, timeout: 25000 }
        );
        break;
      } catch (err) {
        const isCodeCollision =
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === "P2002" &&
          String((err.meta as { target?: unknown })?.target ?? "").includes("agentCode");
        if (isCodeCollision && attempt < 5) continue;
        throw err;
      }
    }

    if (!created) {
      return NextResponse.json(
        { error: "Could not allocate a unique Agent Code. Please try again." },
        { status: 500 }
      );
    }

    await ensureAgentMouForAgent(created.agentId, ctx.userId).catch(() => undefined);

    return NextResponse.json({
      success: true,
      data: created,
      message: `Agent approved! Code: ${created.agentCode} (${created.email})`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
