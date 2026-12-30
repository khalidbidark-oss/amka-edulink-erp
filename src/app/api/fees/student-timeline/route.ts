import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { buildStudentPaymentTimeline } from "@/lib/student-timeline-data";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    const { searchParams } = new URL(req.url);
    const studentId = searchParams.get("studentId")?.trim();
    if (!studentId) {
      return NextResponse.json({ error: "studentId is required." }, { status: 400 });
    }

    const role = String(ctx.role).toUpperCase();
    let includeInternal = false;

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
      includeInternal = true;
    } else {
      await requirePermission("fees:read");
      includeInternal = ["SUPER_ADMIN", "ACCOUNTANT", "COLLEGE_ADMIN"].includes(role);
    }

    const timeline = await buildStudentPaymentTimeline({
      studentId,
      includeInternalAgentFinancials: includeInternal,
    });
    if (!timeline) {
      return NextResponse.json({ error: "Student not found." }, { status: 404 });
    }
    if (role !== "AGENT") {
      assertCollegeAccess(ctx, timeline.collegeId);
    }

    return NextResponse.json(timeline, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleApiError(error);
  }
}
