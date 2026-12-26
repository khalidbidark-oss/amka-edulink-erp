import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess, TenantAccessError } from "@/lib/tenant";
import { generateFeeReceiptPdf } from "@/lib/pdf/receipt";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("receipts:read");
    const { id } = await context.params;

    const receipt = await db.receipt.findUnique({
      where: { id },
      include: {
        college: true,
        payment: {
          include: {
            student: {
              include: {
                course: { select: { name: true, code: true } },
                session: { select: { label: true } },
              },
            },
            allocations: {
              include: {
                installment: {
                  include: { assignment: { select: { title: true } } },
                },
              },
            },
          },
        },
      },
    });

    if (!receipt) {
      return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
    }

    assertCollegeAccess(ctx, receipt.collegeId);
    if (ctx.role === "STUDENT" && receipt.payment.studentId !== ctx.studentProfileId) {
      throw new TenantAccessError("Forbidden: you can only download your own receipts", 403);
    }

    const pdfBuffer = await generateFeeReceiptPdf({
      receiptNo: receipt.receiptNo,
      issuedAt: receipt.issuedAt,
      collegeName: receipt.college.name,
      collegeCode: receipt.college.code,
      collegeAddress: `${receipt.college.address ?? ""}, ${receipt.college.city}, ${receipt.college.state}`,
      collegePhone: receipt.college.contactPhone,
      collegeEmail: receipt.college.contactEmail,
      studentName: receipt.payment.student.fullName,
      enrollmentNo: receipt.payment.student.enrollmentNo,
      courseName: `${receipt.payment.student.course.name} (${receipt.payment.student.course.code})`,
      sessionLabel: receipt.payment.student.session.label,
      paymentMethod: receipt.payment.method,
      referenceNo:
        receipt.payment.razorpayPaymentId ??
        receipt.payment.referenceNo ??
        receipt.payment.id.slice(-8).toUpperCase(),
      totalAmount: Number(receipt.payment.amount),
      isTestMode: receipt.payment.isTestMode,
      allocations: receipt.payment.allocations.map((a) => ({
        label: `${a.installment.assignment.title} — ${a.installment.label}`,
        amount: Number(a.amount),
      })),
    });

    return new NextResponse(new Uint8Array(pdfBuffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${receipt.receiptNo}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
