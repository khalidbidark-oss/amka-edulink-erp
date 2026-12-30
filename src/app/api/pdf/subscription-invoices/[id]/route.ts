import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { ensureCollegeSubscriptions2026Schema } from "@/lib/college-subscriptions";
import { toNum } from "@/lib/agent-fixed-rates";
import { generateCollegeRentInvoicePdfBuffer } from "@/lib/pdf/college-rent-invoice-pdf";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    await ensureCollegeSubscriptions2026Schema();
    const { id } = await context.params;

    const inv = await db.collegeSubscriptionInvoice.findUnique({
      where: { id },
      include: { college: { select: { name: true, code: true } } },
    });
    if (!inv) return NextResponse.json({ error: "Invoice not found." }, { status: 404 });

    const pdf = await generateCollegeRentInvoicePdfBuffer({
      invoiceNo: inv.invoiceNo,
      invoiceDate: inv.invoiceDate.toISOString().slice(0, 10),
      dueDate: inv.dueDate ? inv.dueDate.toISOString().slice(0, 10) : null,
      billingPeriodLabel: inv.billingPeriodLabel,
      paymentStatus: inv.paymentStatus,
      collegeName: inv.college.name,
      collegeCode: inv.college.code,
      baseAmountInr: toNum(inv.baseAmountInr),
      gstAmountInr: toNum(inv.gstAmountInr),
      totalAmountInr: toNum(inv.totalAmountInr),
      paidAmountInr: toNum(inv.paidAmountInr),
      paymentMode: inv.paymentMode,
      referenceUtr: inv.referenceUtr,
      remarks: inv.remarks,
    });

    return new NextResponse(new Uint8Array(pdf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${inv.invoiceNo}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
