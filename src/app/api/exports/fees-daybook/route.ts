import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere } from "@/lib/tenant";
import { buildExcelBuffer } from "@/lib/excel";
import type { PaymentMethod } from "@prisma/client";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("reports:export");
    const sp = req.nextUrl.searchParams;
    const collegeWhere = buildCollegeWhere(ctx, sp.get("collegeId")?.trim() || null);
    const method = sp.get("method")?.trim() as PaymentMethod | null;
    const fromStr = sp.get("from")?.trim() || null;
    const toStr = sp.get("to")?.trim() || null;

    let dateFilter: { gte?: Date; lte?: Date } | undefined;
    if (fromStr || toStr) {
      dateFilter = {};
      if (fromStr) dateFilter.gte = new Date(`${fromStr}T00:00:00.000Z`);
      if (toStr) dateFilter.lte = new Date(`${toStr}T23:59:59.999Z`);
    }

    const payments = await db.payment.findMany({
      where: {
        ...collegeWhere,
        status: { in: ["CAPTURED", "VOIDED", "REFUNDED"] },
        ...(method ? { method } : {}),
        ...(dateFilter ? { paidAt: dateFilter } : {}),
      },
      orderBy: { paidAt: "desc" },
      include: {
        college: { select: { code: true } },
        student: { select: { enrollmentNo: true, fullName: true, phone: true, course: { select: { code: true } } } },
        receipt: { select: { receiptNo: true } },
        allocations: { include: { installment: { include: { assignment: { select: { title: true } } } } } },
      },
    });

    const buffer = await buildExcelBuffer(
      "Day Book Collection Register",
      [
        { header: "Date", key: "date", width: 13 },
        { header: "Receipt No", key: "receiptNo", width: 22 },
        { header: "College", key: "college", width: 12 },
        { header: "Enrollment No", key: "enrollmentNo", width: 18 },
        { header: "Student", key: "student", width: 24 },
        { header: "Course", key: "course", width: 14 },
        { header: "Fee Heads", key: "heads", width: 32 },
        { header: "Mode", key: "method", width: 14 },
        { header: "UTR / Ref", key: "ref", width: 18 },
        { header: "Amount (INR)", key: "amount", width: 14 },
        { header: "Status", key: "status", width: 12 },
        { header: "Received By", key: "by", width: 18 },
        { header: "Remarks / Void Reason", key: "notes", width: 28 },
      ],
      payments.map((p) => ({
        date: (p.paidAt ?? p.createdAt).toISOString().slice(0, 10),
        receiptNo: p.receipt?.receiptNo ?? "—",
        college: p.college.code,
        enrollmentNo: p.student.enrollmentNo,
        student: p.student.fullName,
        course: p.student.course.code,
        heads: p.allocations.map((a) => a.installment.assignment.title).join(", "),
        method: p.method,
        ref: p.referenceNo ?? "—",
        amount: Number(p.amount),
        status: p.status,
        by: p.receivedByName ?? "Accounts Desk",
        notes: p.voidReason || p.notes || "",
      }))
    );

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="amka-edulink-daybook.xlsx"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
