import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { AgentEnquiryStatus, UserRole } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";

const ALLOWED_ROLES: UserRole[] = [
  UserRole.SUPER_ADMIN,
  UserRole.COLLEGE_ADMIN,
  UserRole.ADMISSION_STAFF,
];

const patchSchema = z.object({
  status: z.nativeEnum(AgentEnquiryStatus),
  notes: z.string().trim().max(800).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("agents:read");
    if (!ALLOWED_ROLES.includes(ctx.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await context.params;
    const existing = await db.agentEnquiry.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Agent enquiry not found." }, { status: 404 });
    }

    const body = await req.json();
    const parsed = patchSchema.parse(body);

    const updated = await db.agentEnquiry.update({
      where: { id },
      data: {
        status: parsed.status,
        ...(parsed.notes !== undefined ? { notes: parsed.notes || null } : {}),
        reviewedById: ctx.userId,
        reviewedAt: new Date(),
      },
    });

    await writeAuditLog({
      ctx,
      module: "AGENTS",
      action: "UPDATE_AGENT_ENQUIRY_STATUS",
      entityType: "AgentEnquiry",
      entityId: id,
      oldValue: { status: existing.status },
      newValue: { status: updated.status },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
