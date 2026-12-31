import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { ensureMasterRegistryPhase3Schema } from "@/lib/master-registry-bootstrap";

export const dynamic = "force-dynamic";

const updateModuleStatusSchema = z.object({
  id: z.string().trim().min(1),
  status: z
    .enum(["DRAFT", "UNDER_REVIEW", "PUBLISHED", "UNPUBLISHED", "DEPRECATED", "ARCHIVED"])
    .optional(),
  isRentableToColleges: z.boolean().optional(),
  description: z.string().trim().max(400).optional().nullable(),
  featureName: z.string().trim().min(2).max(100).optional(),
  featureCode: z.string().trim().min(2).max(60).optional(),
  navConfigJson: z.record(z.unknown()).optional().nullable(),
});

export async function GET() {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden: Super Admin only" }, { status: 403 });
    }
    await ensureMasterRegistryPhase3Schema();

    const [modules, orgCount, collegeCount, campusCount, courseCount, userCount] =
      await Promise.all([
        db.moduleRegistry.findMany({
          include: {
            versions: { orderBy: { createdAt: "desc" }, take: 8 },
            features: { orderBy: { name: "asc" } },
            dependencies: {
              include: {
                dependsOnModule: { select: { id: true, code: true, name: true } },
              },
            },
            _count: { select: { assignments: true } },
          },
          orderBy: [{ category: "asc" }, { name: "asc" }],
        }),
        db.organization.count(),
        db.college.count(),
        db.campus.count(),
        db.masterCourse.count(),
        db.user.count(),
      ]);

    return NextResponse.json(
      {
        modules,
        counts: {
          organizations: orgCount,
          colleges: collegeCount,
          campuses: campusCount,
          courses: courseCount,
          users: userCount,
          modules: modules.length,
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden: Super Admin only" }, { status: 403 });
    }
    await ensureMasterRegistryPhase3Schema();

    const parsed = updateModuleStatusSchema.parse(await req.json());
    const existing = await db.moduleRegistry.findUnique({ where: { id: parsed.id } });
    if (!existing) {
      return NextResponse.json({ error: "Module not found" }, { status: 404 });
    }

    if (parsed.featureCode && parsed.featureName) {
      await db.moduleFeature.upsert({
        where: {
          moduleId_featureCode: {
            moduleId: existing.id,
            featureCode: parsed.featureCode.toLowerCase(),
          },
        },
        update: { name: parsed.featureName, isEnabled: true },
        create: {
          moduleId: existing.id,
          featureCode: parsed.featureCode.toLowerCase(),
          name: parsed.featureName,
          isEnabled: true,
        },
      });
    }

    const updated = await db.moduleRegistry.update({
      where: { id: parsed.id },
      data: {
        ...(parsed.status !== undefined
          ? {
              status: parsed.status,
              ...(parsed.status === "PUBLISHED" ? { publishedAt: new Date() } : {}),
            }
          : {}),
        ...(parsed.isRentableToColleges !== undefined
          ? { isRentableToColleges: parsed.isRentableToColleges }
          : {}),
        ...(parsed.description !== undefined ? { description: parsed.description } : {}),
        ...(parsed.navConfigJson !== undefined ? { navConfigJson: parsed.navConfigJson as object } : {}),
        updatedBy: ctx.userId,
      },
    });

    await writeAuditLog({
      ctx,
      module: "master_control",
      action: "UPDATE_MODULE_REGISTRY",
      entityType: "ModuleRegistry",
      entityId: updated.id,
      ipAddress: await getRequestIp(),
      oldValue: { status: existing.status, isRentableToColleges: existing.isRentableToColleges },
      newValue: { status: updated.status, isRentableToColleges: updated.isRentableToColleges },
    });

    return NextResponse.json({ module: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
