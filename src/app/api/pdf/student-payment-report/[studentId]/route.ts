import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { buildStudentPaymentTimeline } from "@/lib/student-timeline-data";
import { generateStudentPaymentReportPdfBuffer } from "@/lib/pdf/student-payment-report-pdf";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ studentId: string }> }
) {
  try {
    const ctx = await requireAuth();
    const { studentId } = await context.params;
    const role = String(ctx.role).toUpperCase();

    if (role === "AGENT") {
      const agent = await db.agentProfile.findUnique({
        where: { userId: ctx.userId },
        select: { id: true },
      });
      const student = await db.student.findUnique({
        where: { id: studentId },
        select: { agentId: true },
      });
      if (!agent || !student || student.agentId !== agent.id) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    } else {
      await requirePermission("fees:read");
    }

    const timeline = await buildStudentPaymentTimeline({
      studentId,
      includeInternalAgentFinancials: false, // Never print internal AMKA rate on fee timeline PDF
    });
    if (!timeline) {
      return NextResponse.json({ error: "Student not found." }, { status: 404 });
    }
    if (role !== "AGENT") {
      assertCollegeAccess(ctx, timeline.collegeId);
    }

    const pdf = await generateStudentPaymentReportPdfBuffer(timeline);
    return new NextResponse(new Uint8Array(pdf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="payment-timeline-${timeline.enrollmentNo}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
