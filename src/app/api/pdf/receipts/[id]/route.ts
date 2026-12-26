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
                  include: {
                    assignment: {
                      select: {
                        id: true,
                        title: true,
                        installments: {
                          select: {
                            amountDue: true,
                            lateFine: true,
                            allocations: {
                              select: {
                                amount: true,
                                payment: {
                                  select: {
                                    id: true,
                                    status: true,
                                    paidAt: true,
                                    createdAt: true,
                                  },
                                },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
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

    // Compute exact balance snapshot AS OF this receipt (for partial payment receipts)
    const primaryAssignment = receipt.payment.allocations[0]?.installment.assignment ?? null;
    const thisPaidTime = (receipt.payment.paidAt ?? receipt.payment.createdAt).getTime();

    let totalNetFee: number | undefined;
    let totalPaidTillDate: number | undefined;
    let remainingBalance: number | undefined;

    if (primaryAssignment) {
      totalNetFee = primaryAssignment.installments.reduce(
        (sum, inst) => sum + Number(inst.amountDue) + Number(inst.lateFine),
        0
      );
      totalPaidTillDate = primaryAssignment.installments.reduce((sum, inst) => {
        const paidOnInst = inst.allocations.reduce((s, alloc) => {
          if (alloc.payment.status !== "CAPTURED") return s;
          const t = (alloc.payment.paidAt ?? alloc.payment.createdAt).getTime();
          if (
            t < thisPaidTime ||
            (t === thisPaidTime && alloc.payment.id <= receipt.payment.id)
          ) {
            return s + Number(alloc.amount);
          }
          return s;
        }, 0);
        return sum + paidOnInst;
      }, 0);
      remainingBalance = Math.max(0, totalNetFee - totalPaidTillDate);
    }

    const pdfBuffer = await generateFeeReceiptPdf({
      receiptNo: receipt.receiptNo,
      issuedAt: receipt.payment.paidAt ?? receipt.issuedAt,
      collegeName: receipt.college.name,
      collegeCode: receipt.college.code,
      collegeAddress: `${receipt.college.address ?? ""}, ${receipt.college.city}, ${receipt.college.state}`,
      collegePhone: receipt.college.contactPhone,
      collegeEmail: receipt.college.contactEmail,
      studentName: receipt.payment.student.fullName,
      enrollmentNo: receipt.payment.student.enrollmentNo,
      courseName: `${receipt.payment.student.course.name} (${receipt.payment.student.course.code})`,
      sessionLabel: receipt.payment.student.session.label,
      feeTitle: primaryAssignment?.title,
      paymentMethod: receipt.payment.method,
      referenceNo:
        receipt.payment.razorpayPaymentId ??
        receipt.payment.referenceNo ??
        receipt.payment.id.slice(-8).toUpperCase(),
      remarks: receipt.payment.notes,
      totalAmount: Number(receipt.payment.amount),
      totalNetFee,
      totalPaidTillDate,
      remainingBalance,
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
