import { NextRequest, NextResponse } from "next/server";
import { StudentStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { maskAadhaar } from "@/lib/crypto";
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
    const agentId = sp.get("agentId")?.trim() || null;
    const status = sp.get("status")?.trim() as StudentStatus | null;
    const search = (sp.get("search") ?? "").trim();

    const where = {
      ...buildAgentScopedWhere(ctx, requestedCollegeId),
      ...(courseId ? { courseId } : {}),
      ...(sessionId ? { sessionId } : {}),
      ...(agentId ? { agentId } : {}),
      ...(status && status in StudentStatus ? { status } : {}),
      ...(search
        ? {
            OR: [
              { fullName: { contains: search, mode: "insensitive" as const } },
              { enrollmentNo: { contains: search, mode: "insensitive" as const } },
              { email: { contains: search, mode: "insensitive" as const } },
              { phone: { contains: search, mode: "insensitive" as const } },
              { aadhaarLast4: { contains: search.replace(/\D/g, "") || "__none__" } },
            ],
          }
        : {}),
    };

    const students = await db.student.findMany({
      where,
      orderBy: { admittedAt: "desc" },
      include: {
        college: { select: { name: true, code: true } },
        course: { select: { code: true, name: true } },
        session: { select: { label: true } },
        agent: { select: { agentCode: true } },
      },
    });

    const buffer = await buildExcelBuffer(
      "Enrolled Students",
      [
        { header: "Enrollment No", key: "enrollmentNo", width: 20 },
        { header: "Full Name", key: "fullName", width: 24 },
        { header: "Father Name", key: "guardian", width: 22 },
        { header: "College", key: "college", width: 28 },
        { header: "Course", key: "course", width: 28 },
        { header: "Session", key: "session", width: 12 },
        { header: "Phone", key: "phone", width: 16 },
        { header: "Email", key: "email", width: 26 },
        { header: "Aadhaar (Masked)", key: "aadhaarMasked", width: 18 },
        { header: "Agent", key: "agent", width: 14 },
        { header: "Status", key: "status", width: 14 },
      ],
      students.map((s) => ({
        enrollmentNo: s.enrollmentNo,
        fullName: s.fullName,
        guardian: s.guardianName ?? "",
        college: `${s.college.name} (${s.college.code})`,
        course: s.course.name,
        session: s.session.label,
        phone: s.phone,
        email: s.email,
        aadhaarMasked: maskAadhaar(s.aadhaarLast4),
        agent: s.agent?.agentCode ?? "Direct",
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
