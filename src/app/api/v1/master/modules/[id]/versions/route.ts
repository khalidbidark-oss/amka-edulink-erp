import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { ensureMasterRegistryPhase3Schema } from "@/lib/master-registry-bootstrap";

export const dynamic = "force-dynamic";

const publishVersionSchema = z.object({
  version: z.string().trim().min(2).max(32),
  changelog: z.string().trim().max(500).optional().nullable(),
  status: z.enum(["DRAFT", "UNDER_REVIEW", "PUBLISHED"]).default("PUBLISHED"),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    await ensureMasterRegistryPhase3Schema();
    const { id } = await context.params;

    const versions = await db.moduleVersion.findMany({
      where: { moduleId: id },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ versions }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    await ensureMasterRegistryPhase3Schema();

    const { id } = await context.params;
    const mod = await db.moduleRegistry.findUnique({ where: { id } });
    if (!mod) {
      return NextResponse.json({ error: "Module not found" }, { status: 404 });
    }

    const parsed = publishVersionSchema.parse(await req.json());
    const now = new Date();

    const created = await db.moduleVersion.upsert({
      where: { moduleId_version: { moduleId: id, version: parsed.version } },
      update: {
        status: parsed.status,
        changelog: parsed.changelog || null,
        publishedBy: parsed.status === "PUBLISHED" ? ctx.userId : null,
        publishedAt: parsed.status === "PUBLISHED" ? now : null,
      },
      create: {
        moduleId: id,
        version: parsed.version,
        status: parsed.status,
        changelog: parsed.changelog || null,
        configSnapshotJson: {
          route: mod.route,
          category: mod.category,
          isRentableToColleges: mod.isRentableToColleges,
        },
        publishedBy: parsed.status === "PUBLISHED" ? ctx.userId : null,
        publishedAt: parsed.status === "PUBLISHED" ? now : null,
      },
    });

    if (parsed.status === "PUBLISHED") {
      await db.moduleRegistry.update({
        where: { id },
        data: {
          currentVersion: parsed.version,
          status: "PUBLISHED",
          publishedAt: now,
          updatedBy: ctx.userId,
        },
      });
    }

    await db.assignmentHistory.create({
      data: {
        moduleId: id,
        action: "VERSION_PUBLISH",
        actorUserId: ctx.userId,
        previousStateJson: { version: mod.currentVersion, status: mod.status },
        newStateJson: { version: parsed.version, status: parsed.status },
        reason: parsed.changelog || `Published ${parsed.version}`,
      },
    });

    await writeAuditLog({
      ctx,
      module: "master_control",
      action: "PUBLISH_MODULE_VERSION",
      entityType: "ModuleVersion",
      entityId: created.id,
      ipAddress: await getRequestIp(),
      newValue: { moduleCode: mod.code, version: parsed.version, status: parsed.status },
    });

    return NextResponse.json({ version: created }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
