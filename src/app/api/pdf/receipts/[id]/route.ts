import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess, TenantAccessError } from "@/lib/tenant";
import { generateFeeReceiptPdf } from "@/lib/pdf/receipt";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("receipts:read");
    const { id } = await context.params;
    const copyMode = req.nextUrl.searchParams.get("copy") === "both" ? "both" : "single";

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

    const thisPaidTime = (receipt.payment.paidAt ?? receipt.payment.createdAt).getTime();
    const seenAssignmentIds = new Set<string>();
    let totalNetFee = 0;
    let totalPaidTillDate = 0;

    for (const alloc of receipt.payment.allocations) {
      const asg = alloc.installment.assignment;
      if (seenAssignmentIds.has(asg.id)) continue;
      seenAssignmentIds.add(asg.id);
      totalNetFee += asg.installments.reduce(
        (sum, inst) => sum + Number(inst.amountDue) + Number(inst.lateFine),
        0
      );
      totalPaidTillDate += asg.installments.reduce((sum, inst) => {
        return (
          sum +
          inst.allocations.reduce((s, a) => {
            if (a.payment.status !== "CAPTURED") return s;
            const t = (a.payment.paidAt ?? a.payment.createdAt).getTime();
            if (t < thisPaidTime || (t === thisPaidTime && a.payment.id <= receipt.payment.id)) {
              return s + Number(a.amount);
            }
            return s;
          }, 0)
        );
      }, 0);
    }
    const remainingBalance = Math.max(0, totalNetFee - totalPaidTillDate);

    const pdfBuffer = await generateFeeReceiptPdf({
      receiptNo: receipt.receiptNo,
      issuedAt: receipt.payment.paidAt ?? receipt.issuedAt,
      collegeName: receipt.college.name,
      collegeCode: receipt.college.code,
      collegeAddress: `${receipt.college.address ?? ""}, ${receipt.college.city}, ${receipt.college.state}`,
      collegePhone: receipt.college.contactPhone,
      collegeEmail: receipt.college.contactEmail,
      studentName: receipt.payment.student.fullName,
      fatherName: receipt.payment.student.guardianName,
      enrollmentNo: receipt.payment.student.enrollmentNo,
      courseName: `${receipt.payment.student.course.name} (${receipt.payment.student.course.code})`,
      sessionLabel: receipt.payment.student.session.label,
      paymentMethod: receipt.payment.method,
      referenceNo:
        receipt.payment.razorpayPaymentId ??
        receipt.payment.referenceNo ??
        receipt.payment.id.slice(-8).toUpperCase(),
      receivedByName: receipt.payment.receivedByName,
      remarks: receipt.payment.notes,
      status: receipt.payment.status,
      voidReason: receipt.payment.voidReason,
      totalAmount: Number(receipt.payment.amount),
      totalNetFee: seenAssignmentIds.size > 0 ? totalNetFee : undefined,
      totalPaidTillDate: seenAssignmentIds.size > 0 ? totalPaidTillDate : undefined,
      remainingBalance: seenAssignmentIds.size > 0 ? remainingBalance : undefined,
      isTestMode: receipt.payment.isTestMode,
      copyMode,
      allocations: receipt.payment.allocations.map((a) => ({
        label: `${a.installment.assignment.title}${a.installment.label !== "Flexible Fee Balance" ? ` — ${a.installment.label}` : ""}`,
        amount: Number(a.amount),
      })),
    });

    const safeFile = receipt.receiptNo.replace(/[^A-Za-z0-9_-]/g, "_");
    return new NextResponse(new Uint8Array(pdfBuffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${safeFile}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
