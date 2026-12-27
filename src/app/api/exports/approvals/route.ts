import { NextRequest, NextResponse } from "next/server";
import { LeadSource } from "@prisma/client";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildExcelBuffer } from "@/lib/excel";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requirePermission("reports:export");
    const type = (req.nextUrl.searchParams.get("type") || "students").toLowerCase();
    const collegeId = req.nextUrl.searchParams.get("collegeId")?.trim() || null;

    if (type === "agents") {
      const enquiries = await db.agentEnquiry.findMany({ orderBy: { createdAt: "desc" } });
      const buf = await buildExcelBuffer(
        "Agent Partner Enquiries",
        [
          { header: "Ref ID", key: "ref", width: 16 },
          { header: "Full Name", key: "name", width: 24 },
          { header: "Agency Name", key: "agency", width: 26 },
          { header: "Phone", key: "phone", width: 15 },
          { header: "Email", key: "email", width: 26 },
          { header: "City / State", key: "loc", width: 22 },
          { header: "Courses", key: "courses", width: 32 },
          { header: "Status", key: "status", width: 13 },
          { header: "Submitted On", key: "date", width: 14 },
        ],
        enquiries.map((e) => ({
          ref: e.referenceNo,
          name: e.fullName,
          agency: e.agencyName,
          phone: e.phone,
          email: e.email,
          loc: e.cityState,
          courses: (e.courseNames || []).join(", "),
          status: e.status,
          date: e.createdAt.toISOString().slice(0, 10),
        }))
      );
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="AMKA_Agent_Partner_Enquiries.xlsx"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    const leads = await db.lead.findMany({
      where: {
        source: LeadSource.WEBSITE,
        ...(collegeId && collegeId !== "ALL"
          ? { OR: [{ assignedCollegeId: collegeId }, { collegeId }] }
          : {}),
      },
      orderBy: { createdAt: "desc" },
      include: { course: { select: { name: true } } },
    });
    const buf = await buildExcelBuffer(
      "Student Registrations",
      [
        { header: "Ref ID", key: "ref", width: 18 },
        { header: "Student Name", key: "name", width: 24 },
        { header: "Father Name", key: "father", width: 20 },
        { header: "Phone", key: "phone", width: 15 },
        { header: "Course", key: "course", width: 26 },
        { header: "10th %", key: "pct10", width: 10 },
        { header: "12th PCB+E %", key: "pct12", width: 12 },
        { header: "Eligibility", key: "elig", width: 14 },
        { header: "Status", key: "status", width: 14 },
        { header: "Date", key: "date", width: 13 },
      ],
      leads.map((l) => ({
        ref: l.referenceNo || l.id.slice(-8).toUpperCase(),
        name: l.fullName,
        father: l.fatherName || "—",
        phone: l.phone,
        course: l.course?.name || "—",
        pct10: l.tenthPercent !== null ? String(l.tenthPercent) : "—",
        pct12: l.twelfthPercent !== null ? String(l.twelfthPercent) : "—",
        elig: l.eligibilityStatus || "—",
        status: l.status,
        date: l.createdAt.toISOString().slice(0, 10),
      }))
    );
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="AMKA_Public_Student_Registrations.xlsx"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
