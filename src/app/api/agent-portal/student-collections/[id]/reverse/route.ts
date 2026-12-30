import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { ensureThreeLedgerAgent2026Schema } from "@/lib/agent-fixed-rates";

export const dynamic = "force-dynamic";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth();
    await ensureThreeLedgerAgent2026Schema();
    const { id } = await context.params;
    const role = String(ctx.role).toUpperCase();

    const row = await db.agentStudentCollection.findUnique({
      where: { id },
      include: { agent: { select: { userId: true } } },
    });
    if (!row) return NextResponse.json({ error: "Receipt not found." }, { status: 404 });

    if (role !== "SUPER_ADMIN") {
      if (role !== "AGENT" || row.agent.userId !== ctx.userId) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }
    if (row.status === "REVERSED") {
      return NextResponse.json({ error: "Already reversed." }, { status: 400 });
    }

    await db.agentStudentCollection.update({
      where: { id },
      data: {
        status: "REVERSED",
        remarks: `${row.remarks ? `${row.remarks} | ` : ""}Reversed by ${ctx.fullName}`,
      },
    });

    await writeAuditLog({
      ctx,
      module: "agent_portal",
      action: "REVERSE_AGENT_STUDENT_COLLECTION",
      entityType: "AgentStudentCollection",
      entityId: id,
      ipAddress: await getRequestIp(),
      newValue: { receiptNo: row.receiptNo },
    });

    return NextResponse.json({ reversed: true });
  } catch (error) {
    return handleApiError(error);
  }
}
