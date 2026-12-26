import { NextRequest, NextResponse } from "next/server";
import { ApplicationStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildAgentScopedWhere } from "@/lib/tenant";
import { buildExcelBuffer } from "@/lib/excel";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("reports:export");
    const sp = req.nextUrl.searchParams;
    const requestedCollegeId = sp.get("collegeId")?.trim() || null;
    const courseId = sp.get("courseId")?.trim() || null;
    const sessionId = sp.get("sessionId")?.trim() || null;
    const status = sp.get("status")?.trim() as ApplicationStatus | null;
    const search = (sp.get("search") ?? "").trim();

    const rows = await db.application.findMany({
      where: {
        ...buildAgentScopedWhere(ctx, requestedCollegeId),
        ...(courseId ? { courseId } : {}),
        ...(sessionId ? { sessionId } : {}),
        ...(status && status in ApplicationStatus ? { status } : {}),
        ...(search
          ? {
              OR: [
                { applicationNo: { contains: search, mode: "insensitive" } },
                { applicantName: { contains: search, mode: "insensitive" } },
                { phone: { contains: search, mode: "insensitive" } },
                { email: { contains: search, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: "desc" },
      include: {
        college: { select: { name: true, code: true } },
        course: { select: { name: true, code: true } },
        session: { select: { label: true } },
        agent: { select: { agentCode: true } },
        student: { select: { enrollmentNo: true } },
        _count: { select: { documents: true } },
      },
    });

    const buffer = await buildExcelBuffer(
      "Admissions Export",
      [
        { header: "Application No", key: "appNo", width: 20 },
        { header: "Applicant Name", key: "name", width: 24 },
        { header: "Phone", key: "phone", width: 15 },
        { header: "Email", key: "email", width: 24 },
        { header: "College", key: "college", width: 28 },
        { header: "Course", key: "course", width: 28 },
        { header: "Session", key: "session", width: 12 },
        { header: "Merit %", key: "merit", width: 10 },
        { header: "Docs", key: "docs", width: 8 },
        { header: "Agent", key: "agent", width: 12 },
        { header: "Enrollment No", key: "enroll", width: 18 },
        { header: "Status", key: "status", width: 14 },
      ],
      rows.map((r) => ({
        appNo: r.applicationNo,
        name: r.applicantName,
        phone: r.phone,
        email: r.email,
        college: `${r.college.name} (${r.college.code})`,
        course: r.course.name,
        session: r.session.label,
        merit: r.meritScore !== null ? Number(r.meritScore) : "",
        docs: r._count.documents,
        agent: r.agent?.agentCode ?? "Direct",
        enroll: r.student?.enrollmentNo ?? "—",
        status: r.status,
      }))
    );

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="amka-edulink-admissions.xlsx"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
