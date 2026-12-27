import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere } from "@/lib/tenant";
import {
  CLASS_TYPE_META,
  DAY_LABEL_MAP,
  formatYearLabel,
  slotDurationHours,
} from "@/lib/timetable-helpers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("timetable:read");
    const collegeId = req.nextUrl.searchParams.get("collegeId")?.trim() || null;
    const sessionId = req.nextUrl.searchParams.get("sessionId")?.trim() || null;
    const courseId = req.nextUrl.searchParams.get("courseId")?.trim() || null;

    const slots = await db.timetableSlot.findMany({
      where: {
        status: "ACTIVE",
        ...buildCollegeWhere(ctx, collegeId),
        ...(courseId ? { courseId } : {}),
        ...(sessionId ? { OR: [{ academicSessionId: sessionId }, { academicSessionId: null }] } : {}),
      },
      orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
      include: {
        college: { select: { name: true, code: true } },
        course: { select: { name: true, code: true } },
        academicSession: { select: { label: true } },
        subject: { select: { code: true, name: true } },
        teacher: { select: { fullName: true, employeeCode: true, designation: true } },
        room: { select: { roomCode: true, roomName: true } },
      },
    });

    const wb = new ExcelJS.Workbook();
    wb.creator = "AMKA EduLink ERP";

    const s1 = wb.addWorksheet("Timetable Schedule");
    s1.columns = [
      { header: "College", key: "college", width: 28 },
      { header: "Session", key: "session", width: 12 },
      { header: "Course", key: "course", width: 32 },
      { header: "Year", key: "year", width: 12 },
      { header: "Batch", key: "batch", width: 12 },
      { header: "Day", key: "day", width: 13 },
      { header: "Start", key: "start", width: 10 },
      { header: "End", key: "end", width: 10 },
      { header: "Class Type", key: "type", width: 18 },
      { header: "Subject Code", key: "subCode", width: 15 },
      { header: "Subject Name", key: "subName", width: 30 },
      { header: "Faculty", key: "faculty", width: 26 },
      { header: "Room / Lab / Ward", key: "room", width: 22 },
    ];
    s1.getRow(1).font = { bold: true };
    for (const r of slots) {
      s1.addRow({
        college: `${r.college.name} (${r.college.code})`,
        session: r.academicSession?.label || "All",
        course: `${r.course.name} (${r.course.code})`,
        year: formatYearLabel(r.academicYear),
        batch: r.batchSection,
        day: DAY_LABEL_MAP[r.dayOfWeek] ?? r.dayOfWeek,
        start: r.startTime,
        end: r.endTime,
        type: CLASS_TYPE_META[r.classType]?.label ?? r.classType,
        subCode: r.subject.code,
        subName: r.subject.name,
        faculty: r.teacher?.fullName || "TBA",
        room: r.room ? `${r.room.roomCode} — ${r.room.roomName}` : r.roomNo,
      });
    }

    const s2 = wb.addWorksheet("Faculty Workload");
    s2.columns = [
      { header: "Faculty", key: "faculty", width: 28 },
      { header: "Theory Hrs", key: "theory", width: 14 },
      { header: "Practical Hrs", key: "practical", width: 14 },
      { header: "Clinical Hrs", key: "clinical", width: 14 },
      { header: "Total Hrs / Week", key: "total", width: 16 },
      { header: "Slots Count", key: "count", width: 14 },
    ];
    s2.getRow(1).font = { bold: true };

    const loadMap = new Map<string, { name: string; theory: number; practical: number; clinical: number; total: number; count: number }>();
    for (const r of slots) {
      const name = r.teacher?.fullName || "Unassigned";
      const cur = loadMap.get(name) ?? { name, theory: 0, practical: 0, clinical: 0, total: 0, count: 0 };
      const hrs = slotDurationHours(r.startTime, r.endTime);
      if (r.classType === "THEORY") cur.theory += hrs;
      else if (r.classType === "PRACTICAL_LAB") cur.practical += hrs;
      else if (r.classType === "CLINICAL_POSTING") cur.clinical += hrs;
      cur.total += hrs;
      cur.count++;
      loadMap.set(name, cur);
    }
    for (const row of loadMap.values()) {
      s2.addRow({
        faculty: row.name,
        theory: Math.round(row.theory * 10) / 10,
        practical: Math.round(row.practical * 10) / 10,
        clinical: Math.round(row.clinical * 10) / 10,
        total: Math.round(row.total * 10) / 10,
        count: row.count,
      });
    }

    const buf = await wb.xlsx.writeBuffer();
    return new NextResponse(new Uint8Array(buf as ArrayBuffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="Timetable_Export_${Date.now()}.xlsx"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
