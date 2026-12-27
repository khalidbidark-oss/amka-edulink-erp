import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildExcelBuffer } from "@/lib/excel";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requirePermission("payroll:manage");
    const runId = req.nextUrl.searchParams.get("runId")?.trim();
    if (!runId) {
      return NextResponse.json({ error: "runId is required" }, { status: 400 });
    }
    const run = await db.payrollRun.findUnique({
      where: { id: runId },
      include: {
        college: { select: { name: true, code: true } },
        payslips: {
          include: {
            staff: {
              select: {
                fullName: true,
                employeeCode: true,
                bankName: true,
                bankAccountNo: true,
                bankIfsc: true,
              },
            },
          },
          orderBy: { staff: { fullName: "asc" } },
        },
      },
    });
    if (!run) return NextResponse.json({ error: "Payroll run not found." }, { status: 404 });

    const buffer = await buildExcelBuffer(
      `NEFT Payout ${run.month}-${run.year}`,
      [
        { header: "Employee Name", key: "name", width: 26 },
        { header: "Emp Code", key: "code", width: 14 },
        { header: "Bank Name", key: "bank", width: 20 },
        { header: "Account No.", key: "acc", width: 22 },
        { header: "IFSC Code", key: "ifsc", width: 14 },
        { header: "Net Salary (INR)", key: "net", width: 16 },
        { header: "Narration", key: "narration", width: 32 },
      ],
      run.payslips.map((p) => ({
        name: p.staff.fullName,
        code: p.staff.employeeCode,
        bank: p.staff.bankName ?? "—",
        acc: p.staff.bankAccountNo ?? "—",
        ifsc: p.staff.bankIfsc ?? "—",
        net: Number(p.netSalary),
        narration: `Salary ${run.month}/${run.year} ${p.staff.employeeCode}`,
      }))
    );

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="AMKA_Bank_Payout_${run.college.code}_${run.month}_${run.year}.xlsx"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
