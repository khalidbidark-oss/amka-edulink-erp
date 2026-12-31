import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import {
  resolveEffectiveModules,
  sanitizeAssignedCollegeIds,
  sanitizeAssignedModules,
  sanitizeModuleActions,
} from "@/lib/module-access";
import {
  evaluatePermission,
  STANDARD_15_ACTIONS,
} from "@/lib/permission-engine";
import type { AuthContext } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const evalSchema = z.object({
  userId: z.string().trim().min(1),
  moduleCode: z.string().trim().min(1),
  courseId: z.string().trim().optional().nullable(),
});

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden: Super Admin only" }, { status: 403 });
    }

    const parsed = evalSchema.parse(await req.json());
    const targetUser = await db.user.findUnique({
      where: { id: parsed.userId },
      include: {
        organization: { select: { id: true, name: true, status: true } },
        college: { select: { id: true, name: true, code: true } },
        agentProfile: { select: { id: true } },
        studentProfile: { select: { id: true } },
      },
    });
    if (!targetUser) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const explicitModules = sanitizeAssignedModules(targetUser.assignedModules);
    const simCtx: AuthContext = {
      userId: targetUser.id,
      email: targetUser.email,
      fullName: targetUser.fullName,
      role: targetUser.role,
      organizationId: targetUser.organizationId,
      organizationName: targetUser.organization?.name ?? null,
      organizationStatus: targetUser.organization?.status ?? null,
      collegeId: targetUser.collegeId,
      collegeName: targetUser.college?.name ?? null,
      collegeCode: targetUser.college?.code ?? null,
      assignedCollegeIds: sanitizeAssignedCollegeIds(targetUser.assignedCollegeIds),
      assignedModules: explicitModules,
      moduleActions: sanitizeModuleActions(targetUser.moduleActions),
      effectiveModules: resolveEffectiveModules(targetUser.role, explicitModules),
      firstAccessibleRoute: "/dashboard",
      agentProfileId: targetUser.agentProfile?.id ?? null,
      studentProfileId: targetUser.studentProfile?.id ?? null,
      sessionId: "simulator",
    };

    const matrix = await Promise.all(
      STANDARD_15_ACTIONS.map(async (action) => {
        const res = await evaluatePermission(simCtx, parsed.moduleCode, action, {
          organizationId: targetUser.organizationId,
          collegeId: targetUser.collegeId,
          courseId: parsed.courseId || null,
        });
        return { action, ...res };
      })
    );

    return NextResponse.json(
      {
        user: {
          id: targetUser.id,
          fullName: targetUser.fullName,
          email: targetUser.email,
          role: targetUser.role,
        },
        moduleCode: parsed.moduleCode,
        matrix,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
