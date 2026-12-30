import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildConsolidatedThreeLedgerReport } from "@/lib/agent-consolidated-data";
import { toNum } from "@/lib/agent-fixed-rates";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("agents:read");
    if (String(ctx.role).toUpperCase() === "AGENT") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const sessionId = searchParams.get("sessionId")?.trim() || undefined;
    const agentId = searchParams.get("agentId")?.trim() || undefined;
    const collegeId = searchParams.get("collegeId")?.trim() || undefined;

    const [data, l1Rows, l2Rows, l3Rows] = await Promise.all([
      buildConsolidatedThreeLedgerReport({
        sessionId,
        agentId,
        collegeId,
        masterCourseId: searchParams.get("masterCourseId")?.trim() || undefined,
        approvalStatus: searchParams.get("approvalStatus")?.trim() || undefined,
        search: searchParams.get("search")?.trim() || undefined,
      }),
      db.agentStudentCollection.findMany({
        where: { ...(agentId ? { agentId } : {}), ...(collegeId ? { collegeId } : {}) },
        include: {
          agent: { select: { agentCode: true, agencyName: true } },
          student: { select: { fullName: true, enrollmentNo: true } },
          lead: { select: { fullName: true, referenceNo: true } },
        },
        orderBy: { paymentDate: "desc" },
      }),
      db.agentAmkaPayment.findMany({
        where: { ...(agentId ? { agentId } : {}), ...(collegeId ? { collegeId } : {}) },
        include: {
          agent: { select: { agentCode: true, agencyName: true } },
          student: { select: { fullName: true, enrollmentNo: true } },
          depositAccount: { select: { name: true } },
        },
        orderBy: { paymentDate: "desc" },
      }),
      db.amkaCollegePayment.findMany({
        where: { ...(collegeId ? { collegeId } : {}), ...(agentId ? { agentId } : {}) },
        include: {
          college: { select: { name: true, code: true } },
          student: { select: { fullName: true, enrollmentNo: true } },
          sourceAccount: { select: { name: true } },
        },
        orderBy: { paymentDate: "desc" },
      }),
    ]);

    const wb = new ExcelJS.Workbook();
    wb.creator = "AMKA EduLink ERP";
    wb.created = new Date();

    const s1 = wb.addWorksheet("Consolidated Summary");
    s1.columns = [
      { header: "Student", key: "studentName", width: 24 },
      { header: "Enrollment / Ref", key: "enrollmentOrRef", width: 18 },
      { header: "Agent", key: "agencyName", width: 22 },
      { header: "Agent Code", key: "agentCode", width: 12 },
      { header: "College", key: "collegeName", width: 26 },
      { header: "Course", key: "courseName", width: 24 },
      { header: "Student Quoted (INR)", key: "studentQuotedFee", width: 20 },
      { header: "L1 Collected (INR)", key: "studentCollected", width: 18 },
      { header: "L1 Pending (INR)", key: "studentPending", width: 18 },
      { header: "Agreed AMKA Rate (INR)", key: "agreedAmkaRate", width: 22 },
      { header: "L2 Paid to AMKA (INR)", key: "amkaReceived", width: 22 },
      { header: "L2 AMKA Due (INR)", key: "amkaDue", width: 18 },
      { header: "College Rate (INR)", key: "agreedCollegeRate", width: 20 },
      { header: "L3 Paid to College (INR)", key: "collegePaid", width: 22 },
      { header: "L3 College Pending (INR)", key: "collegePending", width: 22 },
      { header: "AMKA Gross Margin (INR)", key: "amkaGrossMargin", width: 22 },
    ];
    for (const r of data.rows) s1.addRow(r);

    const s2 = wb.addWorksheet("Ledger 1 Student Collections");
    s2.columns = [
      { header: "Receipt No.", key: "receiptNo", width: 18 },
      { header: "Date", key: "date", width: 14 },
      { header: "Agent", key: "agent", width: 24 },
      { header: "Student", key: "student", width: 24 },
      { header: "Amount (INR)", key: "amount", width: 16 },
      { header: "Mode", key: "mode", width: 14 },
      { header: "Ref/UTR", key: "utr", width: 18 },
      { header: "Status", key: "status", width: 12 },
    ];
    for (const x of l1Rows) {
      s2.addRow({
        receiptNo: x.receiptNo,
        date: x.paymentDate.toISOString().slice(0, 10),
        agent: `${x.agent.agencyName} (${x.agent.agentCode})`,
        student: x.student?.fullName || x.lead?.fullName || "—",
        amount: toNum(x.amountInr),
        mode: x.paymentMode,
        utr: x.referenceUtr || "",
        status: x.status,
      });
    }

    const s3 = wb.addWorksheet("Ledger 2 Agent-to-AMKA");
    s3.columns = [
      { header: "Voucher No.", key: "voucherNo", width: 18 },
      { header: "Date", key: "date", width: 14 },
      { header: "Agent", key: "agent", width: 24 },
      { header: "Student", key: "student", width: 24 },
      { header: "Amount (INR)", key: "amount", width: 16 },
      { header: "Mode", key: "mode", width: 14 },
      { header: "Deposit Account", key: "account", width: 24 },
      { header: "Status", key: "status", width: 12 },
    ];
    for (const x of l2Rows) {
      s3.addRow({
        voucherNo: x.voucherNo,
        date: x.paymentDate.toISOString().slice(0, 10),
        agent: `${x.agent.agencyName} (${x.agent.agentCode})`,
        student: x.student ? `${x.student.fullName} (${x.student.enrollmentNo})` : "On-Account",
        amount: toNum(x.amountInr),
        mode: x.paymentMode,
        account: x.depositAccount.name,
        status: x.status,
      });
    }

    const s4 = wb.addWorksheet("Ledger 3 AMKA-to-College");
    s4.columns = [
      { header: "Voucher No.", key: "voucherNo", width: 18 },
      { header: "Date", key: "date", width: 14 },
      { header: "College", key: "college", width: 28 },
      { header: "Student", key: "student", width: 24 },
      { header: "Amount (INR)", key: "amount", width: 16 },
      { header: "Mode", key: "mode", width: 14 },
      { header: "Source Account", key: "account", width: 24 },
      { header: "Status", key: "status", width: 12 },
    ];
    for (const x of l3Rows) {
      s4.addRow({
        voucherNo: x.voucherNo,
        date: x.paymentDate.toISOString().slice(0, 10),
        college: `${x.college.name} (${x.college.code})`,
        student: x.student ? `${x.student.fullName} (${x.student.enrollmentNo})` : "General Settlement",
        amount: toNum(x.amountInr),
        mode: x.paymentMode,
        account: x.sourceAccount.name,
        status: x.status,
      });
    }

    const buf = await wb.xlsx.writeBuffer();
    return new NextResponse(buf, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="amka-3ledger-consolidated-report.xlsx"',
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
