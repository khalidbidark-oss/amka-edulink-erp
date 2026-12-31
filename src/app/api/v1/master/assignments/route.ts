import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { ensureMasterRegistryPhase3Schema } from "@/lib/master-registry-bootstrap";
import { STANDARD_15_ACTIONS } from "@/lib/permission-engine";

export const dynamic = "force-dynamic";

const createAssignmentSchema = z.object({
  moduleId: z.string().trim().min(1),
  scopeLevel: z.enum(["PLATFORM", "ORGANIZATION", "COLLEGE", "COURSE", "ROLE", "USER"]),
  organizationId: z.string().trim().optional().nullable(),
  collegeId: z.string().trim().optional().nullable(),
  courseId: z.string().trim().optional().nullable(),
  targetRole: z.string().trim().optional().nullable(),
  targetUserId: z.string().trim().optional().nullable(),
  allowedActions: z.array(z.enum(STANDARD_15_ACTIONS)).min(1),
  deniedActions: z.array(z.enum(STANDARD_15_ACTIONS)).optional().default([]),
  startsAt: z.string().trim().optional().nullable(),
  expiresAt: z.string().trim().optional().nullable(),
  reason: z.string().trim().max(300).optional().nullable(),
});

export async function GET() {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden: Super Admin only" }, { status: 403 });
    }
    await ensureMasterRegistryPhase3Schema();

    const [assignments, users, roles] = await Promise.all([
      db.moduleAssignment.findMany({
        include: {
          module: { select: { id: true, code: true, name: true, route: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 150,
      }),
      db.user.findMany({
        where: { isActive: true },
        select: { id: true, fullName: true, email: true, role: true, collegeId: true, organizationId: true },
        orderBy: { fullName: "asc" },
      }),
      Promise.resolve([
        "ORG_ADMIN",
        "COLLEGE_ADMIN",
        "ADMISSION_STAFF",
        "ACCOUNTANT",
        "AGENT",
        "TEACHER_STAFF",
        "LIBRARIAN",
        "HOSTEL_TRANSPORT_MANAGER",
        "STUDENT",
      ]),
    ]);

    return NextResponse.json(
      { assignments, users, roles },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden: Super Admin only" }, { status: 403 });
    }
    await ensureMasterRegistryPhase3Schema();

    const parsed = createAssignmentSchema.parse(await req.json());
    const mod = await db.moduleRegistry.findUnique({ where: { id: parsed.moduleId } });
    if (!mod) {
      return NextResponse.json({ error: "Module not found" }, { status: 404 });
    }

    const created = await db.moduleAssignment.create({
      data: {
        moduleId: mod.id,
        moduleVersion: mod.currentVersion,
        scopeLevel: parsed.scopeLevel,
        organizationId: parsed.organizationId || null,
        collegeId: parsed.collegeId || null,
        courseId: parsed.courseId || null,
        targetRole: parsed.targetRole || null,
        targetUserId: parsed.targetUserId || null,
        allowedActionsJson: parsed.allowedActions,
        deniedActionsJson: parsed.deniedActions,
        status: "ACTIVE",
        startsAt: parsed.startsAt ? new Date(parsed.startsAt) : null,
        expiresAt: parsed.expiresAt ? new Date(parsed.expiresAt) : null,
        assignedBy: ctx.userId,
      },
    });

    await db.assignmentHistory.create({
      data: {
        assignmentId: created.id,
        moduleId: mod.id,
        action: "ASSIGN",
        actorUserId: ctx.userId,
        organizationId: parsed.organizationId || null,
        collegeId: parsed.collegeId || null,
        newStateJson: {
          scopeLevel: created.scopeLevel,
          allowedActions: parsed.allowedActions,
          deniedActions: parsed.deniedActions,
          status: created.status,
        },
        reason: parsed.reason || "Assigned via Master Control",
      },
    });

    await writeAuditLog({
      ctx,
      organizationId: parsed.organizationId || null,
      collegeId: parsed.collegeId || null,
      module: "master_control",
      action: "CREATE_MODULE_ASSIGNMENT",
      entityType: "ModuleAssignment",
      entityId: created.id,
      ipAddress: await getRequestIp(),
      newValue: { moduleCode: mod.code, scopeLevel: created.scopeLevel, actions: parsed.allowedActions },
    });

    return NextResponse.json({ assignment: created }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
