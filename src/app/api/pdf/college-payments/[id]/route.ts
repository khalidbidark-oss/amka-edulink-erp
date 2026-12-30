import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { ensureThreeLedgerAgent2026Schema, toNum } from "@/lib/agent-fixed-rates";
import { generateAmkaCollegeVoucherPdfBuffer } from "@/lib/pdf/amka-college-payment-voucher-pdf";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("agents:read");
    if (String(ctx.role).toUpperCase() === "AGENT") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    await ensureThreeLedgerAgent2026Schema();
    const { id } = await context.params;

    const payment = await db.amkaCollegePayment.findUnique({
      where: { id },
      include: {
        college: { select: { name: true, code: true } },
        student: {
          select: { fullName: true, enrollmentNo: true, course: { select: { name: true } } },
        },
        agent: { select: { agentCode: true, agencyName: true } },
        masterCourse: { select: { name: true } },
        sourceAccount: { select: { name: true } },
      },
    });
    if (!payment) return NextResponse.json({ error: "Voucher not found." }, { status: 404 });

    const pdf = await generateAmkaCollegeVoucherPdfBuffer({
      voucherNo: payment.voucherNo,
      paymentDate: payment.paymentDate.toISOString().slice(0, 10),
      status: payment.status,
      collegeName: payment.college.name,
      collegeCode: payment.college.code,
      studentName: payment.student?.fullName ?? null,
      enrollmentNo: payment.student?.enrollmentNo ?? null,
      agentLabel: payment.agent ? `${payment.agent.agencyName} (${payment.agent.agentCode})` : null,
      courseName: payment.student?.course?.name ?? payment.masterCourse?.name ?? null,
      amountInr: toNum(payment.amountInr),
      paymentMode: payment.paymentMode,
      referenceUtr: payment.referenceUtr,
      sourceAccountName: payment.sourceAccount.name,
      remarks: payment.remarks,
      recordedBy: payment.recordedBy,
    });

    return new NextResponse(new Uint8Array(pdf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${payment.voucherNo}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
