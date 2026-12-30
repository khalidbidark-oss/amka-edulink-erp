import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { ensureAgentFixedRates2026Schema, toNum } from "@/lib/agent-fixed-rates";
import { generateAgentAmkaPaymentReceiptPdf } from "@/lib/pdf/agent-amka-payment-receipt";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth();
    await ensureAgentFixedRates2026Schema();
    const { id } = await context.params;

    const payment = await db.agentAmkaPayment.findUnique({
      where: { id },
      include: {
        agent: {
          include: { user: { select: { fullName: true, phone: true } } },
        },
        student: {
          select: {
            fullName: true,
            enrollmentNo: true,
            course: { select: { name: true } },
            college: { select: { name: true } },
          },
        },
        masterCourse: { select: { name: true } },
        college: { select: { name: true } },
        depositAccount: { select: { name: true } },
      },
    });

    if (!payment) {
      return NextResponse.json({ error: "Payment receipt not found." }, { status: 404 });
    }

    if (String(ctx.role).toUpperCase() === "AGENT") {
      if (payment.agent.userId !== ctx.userId) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    } else {
      await requirePermission("agents:read");
    }

    const pdf = await generateAgentAmkaPaymentReceiptPdf({
      voucherNo: payment.voucherNo,
      paymentDate: payment.paymentDate.toISOString().slice(0, 10),
      status: payment.status,
      agent: {
        agencyName: payment.agent.agencyName,
        agentCode: payment.agent.agentCode,
        agentName: payment.agent.user.fullName,
        phone: payment.agent.user.phone || payment.agent.whatsappPhone || "",
        city: payment.agent.city || "",
      },
      studentName: payment.student?.fullName ?? null,
      enrollmentNo: payment.student?.enrollmentNo ?? null,
      courseName: payment.student?.course?.name ?? payment.masterCourse?.name ?? null,
      collegeName: payment.student?.college?.name ?? payment.college?.name ?? null,
      amountInr: toNum(payment.amountInr),
      paymentMode: payment.paymentMode,
      referenceUtr: payment.referenceUtr,
      depositAccountName: payment.depositAccount.name,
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
