import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { maskAadhaar } from "@/lib/crypto";
import { buildAgentScopedWhere } from "@/lib/tenant";
import { buildExcelBuffer } from "@/lib/excel";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("reports:export");
    const requestedCollegeId = req.nextUrl.searchParams.get("collegeId");
    const where = buildAgentScopedWhere(ctx, requestedCollegeId);

    const students = await db.student.findMany({
      where,
      orderBy: { admittedAt: "desc" },
      include: {
        college: { select: { code: true } },
        course: { select: { code: true, name: true } },
        session: { select: { label: true } },
        agent: { select: { agentCode: true } },
      },
    });

    const buffer = await buildExcelBuffer(
      "Enrolled Students",
      [
        { header: "College", key: "college", width: 12 },
        { header: "Enrollment No", key: "enrollmentNo", width: 20 },
        { header: "Full Name", key: "fullName", width: 24 },
        { header: "Email", key: "email", width: 26 },
        { header: "Phone", key: "phone", width: 16 },
        { header: "Course", key: "course", width: 14 },
        { header: "Session", key: "session", width: 12 },
        { header: "Aadhaar (Masked)", key: "aadhaarMasked", width: 18 },
        { header: "Agent", key: "agent", width: 14 },
        { header: "Status", key: "status", width: 12 },
      ],
      students.map((s) => ({
        college: s.college.code,
        enrollmentNo: s.enrollmentNo,
        fullName: s.fullName,
        email: s.email,
        phone: s.phone,
        course: s.course.code,
        session: s.session.label,
        aadhaarMasked: maskAadhaar(s.aadhaarLast4),
        agent: s.agent?.agentCode ?? "",
        status: s.status,
      }))
    );

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="amka-edulink-students.xlsx"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
