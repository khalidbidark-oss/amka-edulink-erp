import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess, TenantAccessError } from "@/lib/tenant";
import { generateFeeReceiptPdf } from "@/lib/pdf/receipt";
import { loadCustomLogoBufferForPdf, loadReceiptData } from "@/lib/pdf/receipt-data";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("receipts:read");
    const { id } = await context.params;

    const data = await loadReceiptData(id);
    if (!data) {
      return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
    }

    assertCollegeAccess(ctx, data.collegeId);
    if (ctx.role === "STUDENT" && data.studentId !== ctx.studentProfileId) {
      throw new TenantAccessError("Forbidden: you can only download your own receipts", 403);
    }

    const customLogoBuffer = await loadCustomLogoBufferForPdf(data.customLogoSetting);

    // Always generates 1-page A4 Portrait Dual-Copy PDF (STUDENT COPY + COLLEGE COPY)
    const pdfBuffer = await generateFeeReceiptPdf({
      receiptNo: data.receiptNo,
      issuedAt: data.issuedAt,
      collegeName: data.collegeName,
      collegeCode: data.collegeCode,
      collegeAddress: data.collegeAddress,
      collegePhone: data.collegePhone,
      collegeEmail: data.collegeEmail,
      studentName: data.studentName,
      fatherName: data.fatherName,
      enrollmentNo: data.enrollmentNo,
      courseName: data.courseName,
      sessionLabel: data.sessionLabel,
      paymentMethod: data.paymentMethod,
      referenceNo: data.referenceNo,
      receivedByName: data.receivedByName,
      remarks: data.remarks,
      status: data.status,
      voidReason: data.voidReason,
      totalAmount: data.totalAmount,
      totalNetFee: data.totalNetFee,
      totalPaidTillDate: data.totalPaidTillDate,
      remainingBalance: data.remainingBalance,
      isTestMode: data.isTestMode,
      customLogoBuffer,
      allocations: data.allocations,
    });

    const safeFile = data.receiptNo.replace(/[^A-Za-z0-9_-]/g, "_");
    return new NextResponse(new Uint8Array(pdfBuffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${safeFile}_A4_Dual_Copy.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
