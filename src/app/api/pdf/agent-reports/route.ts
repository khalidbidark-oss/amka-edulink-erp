import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildAgentReportData } from "@/lib/agent-reports-data";
import { generateAgentReportsPdfBuffer } from "@/lib/pdf/agent-reports-pdf";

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

    const pdf = await generateAgentReportsPdfBuffer({
      reportType,
      title:
        reportType === "COURSE_WISE"
          ? "Course-Wise Agent Admissions & Fixed-Rate Summary"
          : "College-Wise Approved Admissions & Settlement Summary",
      subtitle:
        reportType === "COLLEGE_WISE"
          ? "Includes strictly Super Admin approved & college-assigned students"
          : "Includes all agent-submitted & enrolled students grouped by course",
      rows:
        reportType === "COURSE_WISE"
          ? data.courseWise.map((r) => ({
              primaryLabel: `${r.courseName} (${r.courseCode})`,
              secondaryLabel: `${r.department} • ${r.approvedCollegeCount} Approved / ${r.pendingCollegeCount} Pending`,
              studentCount: r.studentCount,
              totalStudentFee: r.totalStudentFee,
              totalFixedPayable: r.totalFixedPayable,
              totalAgentPaid: r.totalAgentPaid,
              balanceDue: r.balanceDue,
            }))
          : data.collegeWise.map((r) => ({
              primaryLabel: r.collegeName,
              secondaryLabel: `Code: ${r.collegeCode}`,
              studentCount: r.studentCount,
              totalStudentFee: r.totalStudentFee,
              totalFixedPayable: r.totalFixedPayable,
              totalAgentPaid: r.totalAgentPaid,
              balanceDue: r.balanceDue,
            })),
      totals:
        reportType === "COURSE_WISE"
          ? data.totals
          : data.collegeWise.reduce(
              (acc, r) => {
                acc.studentCount += r.studentCount;
                acc.totalStudentFee += r.totalStudentFee;
                acc.totalFixedPayable += r.totalFixedPayable;
                acc.totalAgentPaid += r.totalAgentPaid;
                acc.balanceDue += r.balanceDue;
                return acc;
              },
              {
                studentCount: 0,
                totalStudentFee: 0,
                totalFixedPayable: 0,
                totalAgentPaid: 0,
                balanceDue: 0,
              }
            ),
    });

    return new NextResponse(new Uint8Array(pdf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="agent-${reportType.toLowerCase()}-report.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
