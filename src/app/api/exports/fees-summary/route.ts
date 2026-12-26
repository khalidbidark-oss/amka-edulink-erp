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

    const assignments = await db.studentFeeAssignment.findMany({
      where,
      include: {
        college: { select: { name: true, code: true } },
        student: {
          select: {
            id: true,
            course: { select: { name: true, code: true } },
          },
        },
        installments: { select: { amountDue: true, lateFine: true, amountPaid: true } },
      },
    });

    const grouped = new Map<
      string,
      {
        college: string;
        course: string;
        students: Set<string>;
        billed: number;
        collected: number;
      }
    >();

    for (const a of assignments) {
      const key = `${a.college.code}::${a.student.course.code}`;
      let entry = grouped.get(key);
      if (!entry) {
        entry = {
          college: `${a.college.name} (${a.college.code})`,
          course: `${a.student.course.name} (${a.student.course.code})`,
          students: new Set(),
          billed: 0,
          collected: 0,
        };
        grouped.set(key, entry);
      }
      entry.students.add(a.student.id);
      for (const i of a.installments) {
        entry.billed += Number(i.amountDue) + Number(i.lateFine);
        entry.collected += Number(i.amountPaid);
      }
    }

    const buffer = await buildExcelBuffer(
      "College & Course Fee Summary",
      [
        { header: "College", key: "college", width: 32 },
        { header: "Course", key: "course", width: 30 },
        { header: "Students", key: "students", width: 12 },
        { header: "Total Billed (INR)", key: "billed", width: 18 },
        { header: "Total Collected (INR)", key: "collected", width: 20 },
        { header: "Pending Dues (INR)", key: "pending", width: 18 },
      ],
      Array.from(grouped.values()).map((g) => ({
        college: g.college,
        course: g.course,
        students: g.students.size,
        billed: Math.round(g.billed * 100) / 100,
        collected: Math.round(g.collected * 100) / 100,
        pending: Math.max(0, Math.round((g.billed - g.collected) * 100) / 100),
      }))
    );

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="amka-edulink-fee-summary.xlsx"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
