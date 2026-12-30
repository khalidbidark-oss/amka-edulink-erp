import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { db } from "@/lib/db";
import { requireAuth, requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildAgentReportData } from "@/lib/agent-reports-data";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    const { searchParams } = new URL(req.url);
    const reportType =
      searchParams.get("type")?.toUpperCase() === "COLLEGE_WISE"
        ? "COLLEGE_WISE"
        : "COURSE_WISE";
    let agentId = searchParams.get("agentId")?.trim() || undefined;
    const sessionId = searchParams.get("sessionId")?.trim() || undefined;
    const department = searchParams.get("department")?.trim() || undefined;

    if (String(ctx.role).toUpperCase() === "AGENT") {
      const agent = await db.agentProfile.findUnique({
        where: { userId: ctx.userId },
        select: { id: true },
      });
      if (!agent) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      agentId = agent.id;
    } else {
      await requirePermission("agents:read");
    }

    const data = await buildAgentReportData({ agentId, sessionId, department });

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "AMKA EduLink ERP";
    workbook.created = new Date();

    if (reportType === "COURSE_WISE") {
      const sheet = workbook.addWorksheet("Course-Wise Report");
      sheet.columns = [
        { header: "Department", key: "department", width: 22 },
        { header: "Course", key: "courseName", width: 32 },
        { header: "Course Code", key: "courseCode", width: 14 },
        { header: "Total Students", key: "studentCount", width: 15 },
        { header: "Approved Colleges", key: "approvedCollegeCount", width: 18 },
        { header: "Pending College", key: "pendingCollegeCount", width: 16 },
        { header: "Student Admission Fee (INR)", key: "totalStudentFee", width: 24 },
        { header: "AMKA Fixed Payable (INR)", key: "totalFixedPayable", width: 24 },
        { header: "Agent Paid to AMKA (INR)", key: "totalAgentPaid", width: 24 },
        { header: "Balance Due (INR)", key: "balanceDue", width: 18 },
      ];
      for (const r of data.courseWise) {
        sheet.addRow(r);
      }
    } else {
      const sheet = workbook.addWorksheet("College-Wise Report");
      sheet.columns = [
        { header: "Affiliated College", key: "collegeName", width: 34 },
        { header: "College Code", key: "collegeCode", width: 16 },
        { header: "Approved Students", key: "studentCount", width: 18 },
        { header: "Student Admission Fee (INR)", key: "totalStudentFee", width: 24 },
        { header: "AMKA Fixed Payable (INR)", key: "totalFixedPayable", width: 24 },
        { header: "Agent Paid to AMKA (INR)", key: "totalAgentPaid", width: 24 },
        { header: "Balance Due (INR)", key: "balanceDue", width: 18 },
      ];
      for (const r of data.collegeWise) {
        sheet.addRow(r);
      }
    }

    const buf = await workbook.xlsx.writeBuffer();
    return new NextResponse(buf, {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="agent-${reportType.toLowerCase()}-report.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
