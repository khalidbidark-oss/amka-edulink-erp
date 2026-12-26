import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere } from "@/lib/tenant";
import { buildExcelBuffer } from "@/lib/excel";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("reports:export");
    const where = buildCollegeWhere(ctx, req.nextUrl.searchParams.get("collegeId"));

    const installments = await db.feeInstallment.findMany({
      where: { ...where, status: { in: ["PENDING", "PARTIAL", "OVERDUE"] } },
      orderBy: { dueDate: "asc" },
      include: {
        college: { select: { code: true } },
        assignment: {
          include: {
            student: { select: { enrollmentNo: true, fullName: true, phone: true } },
          },
        },
      },
    });

    const buffer = await buildExcelBuffer(
      "Fee Dues Report",
      [
        { header: "College", key: "college", width: 12 },
        { header: "Enrollment No", key: "enrollmentNo", width: 18 },
        { header: "Student", key: "student", width: 24 },
        { header: "Phone", key: "phone", width: 16 },
        { header: "Installment", key: "label", width: 22 },
        { header: "Due Date", key: "dueDate", width: 14 },
        { header: "Amount Due", key: "amountDue", width: 14 },
        { header: "Late Fine", key: "lateFine", width: 12 },
        { header: "Paid", key: "paid", width: 12 },
        { header: "Balance", key: "balance", width: 14 },
        { header: "Status", key: "status", width: 12 },
      ],
      installments.map((i) => {
        const due = Number(i.amountDue);
        const fine = Number(i.lateFine);
        const paid = Number(i.amountPaid);
        return {
          college: i.college.code,
          enrollmentNo: i.assignment.student.enrollmentNo,
          student: i.assignment.student.fullName,
          phone: i.assignment.student.phone,
          label: i.label,
          dueDate: i.dueDate.toISOString().slice(0, 10),
          amountDue: due,
          lateFine: fine,
          paid,
          balance: Math.max(0, due + fine - paid),
          status: i.status,
        };
      })
    );

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="amka-edulink-fee-dues.xlsx"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
