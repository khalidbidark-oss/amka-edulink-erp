import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { loadCustomLogoBufferForPdf } from "@/lib/pdf/receipt-data";
import { generateTimetableLandscapePdf } from "@/lib/pdf/timetable-pdf";
import { getPublicSiteSettings } from "@/lib/site-settings";
import { buildCollegeWhere } from "@/lib/tenant";
import { DEFAULT_PERIOD_TEMPLATE, formatYearLabel } from "@/lib/timetable-helpers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("timetable:read");
    const sp = req.nextUrl.searchParams;
    const mode = (sp.get("mode") || "CLASS").toUpperCase();
    const collegeId = sp.get("collegeId")?.trim() || ctx.collegeId || "";
    const sessionId = sp.get("sessionId")?.trim() || null;
    const courseId = sp.get("courseId")?.trim() || null;
    const yearNum = Number(sp.get("academicYear") || "1") || 1;
    const facultyId = sp.get("facultyId")?.trim() || null;

    const [siteSettings, logoSetting] = await Promise.all([
      getPublicSiteSettings(),
      db.siteSetting.findUnique({ where: { key: "custom_logo" } }).catch(() => null),
    ]);
    const customLogoBuffer = await loadCustomLogoBufferForPdf(
      logoSetting
        ? {
            driver: logoSetting.driver || "blob",
            storageKey: logoSetting.value,
            mimeType: logoSetting.mimeType || "image/png",
          }
        : null
    );

    const college = collegeId
      ? await db.college.findUnique({ where: { id: collegeId }, select: { id: true, name: true, code: true } })
      : null;
    const session = sessionId
      ? await db.academicSession.findUnique({ where: { id: sessionId }, select: { label: true } })
      : null;

    let title = "WEEKLY CLASS TIMETABLE";
    let subtitle = "";
    let slotsWhere: Record<string, unknown> = { status: "ACTIVE" };

    if (mode === "FACULTY" && facultyId) {
      const fac = await db.staffProfile.findUnique({
        where: { id: facultyId },
        select: { fullName: true, designation: true, employeeCode: true },
      });
      title = "FACULTY PERSONAL WEEKLY TIMETABLE";
      subtitle = fac ? `${fac.fullName} (${fac.designation} · ${fac.employeeCode})` : "Faculty Schedule";
      slotsWhere = {
        ...slotsWhere,
        teacherId: facultyId,
        ...(sessionId ? { OR: [{ academicSessionId: sessionId }, { academicSessionId: null }] } : {}),
      };
    } else {
      const course = courseId
        ? await db.course.findUnique({ where: { id: courseId }, select: { name: true, code: true } })
        : null;
      subtitle = course
        ? `${course.name} (${course.code}) · ${formatYearLabel(yearNum)}`
        : formatYearLabel(yearNum);
      slotsWhere = {
        ...slotsWhere,
        ...buildCollegeWhere(ctx, collegeId || null),
        ...(courseId ? { courseId } : {}),
        academicYear: yearNum,
        ...(sessionId ? { OR: [{ academicSessionId: sessionId }, { academicSessionId: null }] } : {}),
      };
    }

    const [templatesRaw, slots] = await Promise.all([
      collegeId
        ? db.collegePeriodTemplate.findMany({ where: { collegeId }, orderBy: { slotOrder: "asc" } })
        : Promise.resolve([]),
      db.timetableSlot.findMany({
        where: slotsWhere,
        orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
        include: {
          course: { select: { name: true, code: true } },
          subject: { select: { code: true, name: true } },
          teacher: { select: { fullName: true } },
          room: { select: { roomCode: true } },
        },
      }),
    ]);

    const periods = templatesRaw.length > 0 ? templatesRaw : DEFAULT_PERIOD_TEMPLATE;
    const pdfBuf = await generateTimetableLandscapePdf({
      title,
      brandName: siteSettings.brandName,
      collegeName: college?.name || siteSettings.brandName,
      sessionLabel: session?.label || "All Sessions",
      subtitle,
      effectiveDate: new Date().toISOString().slice(0, 10),
      customLogoBuffer,
      periods,
      slots: slots.map((s) => ({
        dayOfWeek: s.dayOfWeek,
        startTime: s.startTime,
        endTime: s.endTime,
        subjectCode: s.subject.code,
        subjectName: s.subject.name,
        courseLabel: `${s.course.name} (${s.course.code})`,
        facultyName: s.teacher?.fullName ?? null,
        roomNo: s.room?.roomCode || s.roomNo,
        batchSection: s.batchSection,
        classType: s.classType,
      })),
    });

    return new NextResponse(new Uint8Array(pdfBuf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="Timetable_${mode}_${Date.now()}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
