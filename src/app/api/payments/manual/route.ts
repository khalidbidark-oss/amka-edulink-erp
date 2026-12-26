import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { manualPaymentSchema, parseFlexibleDate } from "@/lib/validators/phase3";
import { recordManualPaymentAtomic } from "@/lib/fees-ledger";

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("fees:manage");
    const body = await req.json();
    const parsed = manualPaymentSchema.parse(body);

    const requestedAllocs =
      parsed.allocations && parsed.allocations.length > 0
        ? parsed.allocations
        : [{ installmentId: parsed.installmentId!, amount: parsed.amount! }];

    // Deduplicate same installmentId if somehow sent twice
    const mergedMap = new Map<string, number>();
    for (const row of requestedAllocs) {
      mergedMap.set(row.installmentId, (mergedMap.get(row.installmentId) ?? 0) + Number(row.amount));
    }
    const instIds = Array.from(mergedMap.keys());

    const installments = await db.feeInstallment.findMany({
      where: { id: { in: instIds } },
      include: {
        college: { select: { id: true, code: true, name: true } },
        assignment: {
          include: {
            student: { select: { id: true, fullName: true, enrollmentNo: true, phone: true } },
          },
        },
      },
    });

    if (installments.length !== instIds.length) {
      return NextResponse.json(
        { error: "One or more selected fee records were not found. Please refresh." },
        { status: 404 }
      );
    }

    // Derive college & student directly from DB fee records (never rely on sidebar scope!)
    const collegeId = installments[0].collegeId;
    const student = installments[0].assignment.student;
    const collegeCode = installments[0].college.code;
    assertCollegeAccess(ctx, collegeId);

    for (const inst of installments) {
      if (inst.collegeId !== collegeId || inst.assignment.studentId !== student.id) {
        return NextResponse.json(
          { error: "All fee heads in a single receipt must belong to the same student." },
          { status: 400 }
        );
      }
      const reqAmt = mergedMap.get(inst.id) ?? 0;
      const totalDue = Number(inst.amountDue) + Number(inst.lateFine);
      const balance = Math.max(0, totalDue - Number(inst.amountPaid));
      if (balance <= 0.009) {
        return NextResponse.json(
          { error: `"${inst.assignment.title}" is already fully paid.` },
          { status: 409 }
        );
      }
      if (reqAmt <= 0) {
        return NextResponse.json({ error: "Payment amount must be greater than ₹0." }, { status: 400 });
      }
      if (reqAmt > balance + 0.01) {
        return NextResponse.json(
          {
            error: `Amount ₹${reqAmt.toFixed(2)} exceeds pending balance ₹${balance.toFixed(2)} for "${inst.assignment.title}".`,
          },
          { status: 400 }
        );
      }
    }

    const paidAtDate = parseFlexibleDate(parsed.paidAt);

    const atomicResult = await recordManualPaymentAtomic({
      collegeId,
      collegeCode,
      studentId: student.id,
      studentName: student.fullName,
      enrollmentNo: student.enrollmentNo,
      method: parsed.method,
      paidAt: paidAtDate,
      referenceNo: parsed.referenceNo,
      notes: parsed.notes,
      accountBookId: parsed.accountBookId,
      actorUserId: ctx.userId,
      receivedByName: ctx.fullName,
      allocations: installments.map((inst) => ({
        installmentId: inst.id,
        amount: Math.round((mergedMap.get(inst.id) ?? 0) * 100) / 100,
        currentPaid: Number(inst.amountPaid),
        totalDue: Number(inst.amountDue) + Number(inst.lateFine),
        status: inst.status,
      })),
    });

    // Compute fresh total paid & balance across allocated installments
    const totalDueSum = installments.reduce(
      (s, i) => s + Number(i.amountDue) + Number(i.lateFine),
      0
    );
    const totalPaidSum =
      installments.reduce((s, i) => s + Number(i.amountPaid), 0) + atomicResult.totalAmount;
    const remainingBalance = Math.max(0, Math.round((totalDueSum - totalPaidSum) * 100) / 100);

    await writeAuditLog({
      ctx,
      collegeId,
      module: "PAYMENTS",
      action: "MANUAL_PAYMENT_RECORDED",
      entityType: "Payment",
      entityId: atomicResult.payment.id,
      newValue: {
        method: parsed.method,
        amount: atomicResult.totalAmount,
        receiptNo: atomicResult.receipt.receiptNo,
        referenceNo: parsed.referenceNo,
        accountBook: atomicResult.bookName,
        feeHeadsCount: installments.length,
        remainingBalance,
      },
      ipAddress: await getRequestIp(),
    });

    const feeTitles = installments.map((i) => i.assignment.title).join(", ");
    const whatsappMessage = `Fee Payment Received — AMKA EduLink\nReceipt No: ${atomicResult.receipt.receiptNo}\nStudent: ${student.fullName} (${student.enrollmentNo})\nPaid Amount: ₹${atomicResult.totalAmount.toLocaleString("en-IN")}\nMode: ${parsed.method}\nFor: ${feeTitles}\nThank you!`;

    return NextResponse.json(
      {
        paymentId: atomicResult.payment.id,
        receiptId: atomicResult.receipt.id,
        receiptNo: atomicResult.receipt.receiptNo,
        receiptPdfUrl: `/api/pdf/receipts/${atomicResult.receipt.id}`,
        receiptBothUrl: `/api/pdf/receipts/${atomicResult.receipt.id}?copy=both`,
        studentPhone: student.phone,
        whatsappMessage,
        amountPaidNow: atomicResult.totalAmount,
        totalPaid: Math.round(totalPaidSum * 100) / 100,
        remainingBalance,
        status: remainingBalance <= 0.01 ? "PAID" : "PARTIAL",
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
