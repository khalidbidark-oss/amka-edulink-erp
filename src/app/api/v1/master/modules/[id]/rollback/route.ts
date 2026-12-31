import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { ensureMasterRegistryPhase3Schema } from "@/lib/master-registry-bootstrap";

export const dynamic = "force-dynamic";

const rollbackSchema = z.object({
  version: z.string().trim().min(1),
  reason: z.string().trim().max(300).optional().nullable(),
});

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

    const parsed = rollbackSchema.parse(await req.json());
    const targetVer = await db.moduleVersion.findUnique({
      where: { moduleId_version: { moduleId: id, version: parsed.version } },
    });
    if (!targetVer) {
      return NextResponse.json({ error: "Target version not found" }, { status: 404 });
    }

    const updated = await db.moduleRegistry.update({
      where: { id },
      data: {
        currentVersion: targetVer.version,
        status: "PUBLISHED",
        updatedBy: ctx.userId,
      },
    });

    await db.assignmentHistory.create({
      data: {
        moduleId: id,
        action: "VERSION_ROLLBACK",
        actorUserId: ctx.userId,
        previousStateJson: { version: mod.currentVersion },
        newStateJson: { version: targetVer.version },
        reason: parsed.reason || `Rolled back to ${targetVer.version}`,
      },
    });

    await writeAuditLog({
      ctx,
      module: "master_control",
      action: "ROLLBACK_MODULE_VERSION",
      entityType: "ModuleRegistry",
      entityId: id,
      ipAddress: await getRequestIp(),
      oldValue: { version: mod.currentVersion },
      newValue: { version: targetVer.version },
    });

    return NextResponse.json({ module: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
