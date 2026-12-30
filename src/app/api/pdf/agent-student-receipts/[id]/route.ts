import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { ensureThreeLedgerAgent2026Schema, toNum } from "@/lib/agent-fixed-rates";
import { generateAgentStudentReceiptPdfBuffer } from "@/lib/pdf/agent-student-receipt-pdf";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth();
    await ensureThreeLedgerAgent2026Schema();
    const { id } = await context.params;

    const row = await db.agentStudentCollection.findUnique({
      where: { id },
      include: {
        agent: { include: { user: { select: { fullName: true, phone: true } } } },
        student: {
          select: {
            fullName: true,
            enrollmentNo: true,
            course: { select: { name: true } },
            college: { select: { name: true } },
          },
        },
        lead: { select: { fullName: true, referenceNo: true, department: true } },
        masterCourse: { select: { name: true } },
        college: { select: { name: true } },
      },
    });
    if (!row) return NextResponse.json({ error: "Receipt not found." }, { status: 404 });

    if (String(ctx.role).toUpperCase() === "AGENT") {
      if (row.agent.userId !== ctx.userId) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    } else {
      await requirePermission("agents:read");
    }

    const pdf = await generateAgentStudentReceiptPdfBuffer({
      receiptNo: row.receiptNo,
      paymentDate: row.paymentDate.toISOString().slice(0, 10),
      status: row.status,
      agent: {
        agencyName: row.agent.agencyName,
        agentCode: row.agent.agentCode,
        agentName: row.agent.user.fullName,
        phone: row.agent.user.phone || row.agent.whatsappPhone || "",
      },
      studentName: row.student?.fullName ?? row.lead?.fullName ?? "Student",
      enrollmentOrRef: row.student?.enrollmentNo ?? row.lead?.referenceNo ?? "—",
      courseName:
        row.student?.course?.name ?? row.masterCourse?.name ?? row.lead?.department ?? "—",
      collegeName: row.student?.college?.name ?? row.college?.name ?? null,
      amountInr: toNum(row.amountInr),
      paymentMode: row.paymentMode,
      referenceUtr: row.referenceUtr,
      remarks: row.remarks,
      recordedBy: row.recordedBy,
    });

    return new NextResponse(new Uint8Array(pdf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${row.receiptNo}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
