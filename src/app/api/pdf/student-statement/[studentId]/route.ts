import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess, TenantAccessError } from "@/lib/tenant";
import { generateStudentStatementPdf, type StatementEntry } from "@/lib/pdf/student-statement";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ studentId: string }> }
) {
  try {
    const ctx = await requirePermission("fees:read");
    const { studentId } = await context.params;

    const student = await db.student.findUnique({
      where: { id: studentId },
      include: {
        college: true,
        course: { select: { name: true, code: true } },
        session: { select: { label: true } },
        studentFeeAssignments: {
          orderBy: { createdAt: "asc" },
          include: { installments: true },
        },
        payments: {
          where: { status: "CAPTURED" },
          orderBy: { paidAt: "asc" },
          include: { receipt: { select: { receiptNo: true } } },
        },
      },
    });
    if (!student) return NextResponse.json({ error: "Student not found." }, { status: 404 });
    assertCollegeAccess(ctx, student.collegeId);
    if (ctx.role === "STUDENT" && student.id !== ctx.studentProfileId) {
      throw new TenantAccessError("Forbidden", 403);
    }

    const rawEvents: Array<{ date: Date; description: string; debit: number; credit: number; ref?: string }> = [];
    let totalBilled = 0;
    let totalPaid = 0;

    for (const a of student.studentFeeAssignments) {
      const fine = a.installments.reduce((s, i) => s + Number(i.lateFine), 0);
      const amt = Number(a.netAmount) + fine;
      totalBilled += amt;
      rawEvents.push({
        date: a.createdAt,
        description: `Fee Assigned: ${a.title}`,
        debit: amt,
        credit: 0,
      });
    }
    for (const p of student.payments) {
      const amt = Number(p.amount);
      totalPaid += amt;
      rawEvents.push({
        date: p.paidAt ?? p.createdAt,
        description: `Payment (${p.method})`,
        debit: 0,
        credit: amt,
        ref: p.receipt?.receiptNo ?? p.referenceNo ?? undefined,
      });
    }

    rawEvents.sort((a, b) => a.date.getTime() - b.date.getTime());
    let running = 0;
    const entries: StatementEntry[] = rawEvents.map((e) => {
      running += e.debit - e.credit;
      return { ...e, balance: Math.max(0, Math.round(running * 100) / 100) };
    });

    const pdf = await generateStudentStatementPdf({
      studentName: student.fullName,
      fatherName: student.guardianName,
      enrollmentNo: student.enrollmentNo,
      collegeName: student.college.name,
      collegeCode: student.college.code,
      courseName: `${student.course.name} (${student.course.code})`,
      sessionLabel: student.session.label,
      totalBilled,
      totalPaid,
      totalPending: Math.max(0, totalBilled - totalPaid),
      entries,
    });

    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="statement-${student.enrollmentNo.replace(/[^A-Za-z0-9_-]/g, "_")}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
