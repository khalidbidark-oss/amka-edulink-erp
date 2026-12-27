import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { loadCustomLogoBufferForPdf } from "@/lib/pdf/receipt-data";
import { getPublicSiteSettings } from "@/lib/site-settings";
import {
  generateDateSheetPdf,
  generateHallTicketsPdf,
  generateMarksheetsPdf,
  generateTabulationRegisterPdf,
} from "@/lib/pdf/exam-pdfs";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("exams:read");
    const sp = req.nextUrl.searchParams;
    const type = (sp.get("type") || "datesheet").toLowerCase();
    const examId = sp.get("examId")?.trim();
    const studentId = sp.get("studentId")?.trim() || null;

    if (!examId) {
      return NextResponse.json({ error: "examId query parameter is required." }, { status: 400 });
    }

    const exam = await db.exam.findUnique({
      where: { id: examId },
      include: {
        college: true,
        course: true,
        session: true,
        schedules: {
          orderBy: { examDate: "asc" },
          include: {
            subject: true,
            room: true,
            invigilatorFaculty: true,
            marks: true,
          },
        },
        admitCards: {
          include: { student: true },
          orderBy: { seatNo: "asc" },
        },
        results: {
          include: { student: true },
          orderBy: [{ classRank: "asc" }, { percentage: "desc" }],
        },
      },
    });
    if (!exam) return NextResponse.json({ error: "Exam cycle not found." }, { status: 404 });
    assertCollegeAccess(ctx, exam.collegeId);

    // Strict student self-service scoping
    const isStudent = ctx.role === "STUDENT";
    if (isStudent) {
      if (type === "tr" || type === "halltickets-bulk" || type === "marksheets-bulk") {
        return NextResponse.json({ error: "Forbidden for student accounts." }, { status: 403 });
      }
      if ((type === "hallticket" || type === "marksheet") && studentId !== ctx.studentProfileId) {
        return NextResponse.json({ error: "Forbidden: you can only download your own document." }, { status: 403 });
      }
    }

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

    const origin = req.nextUrl.origin;
    const baseMeta = {
      brandName: siteSettings.brandName,
      collegeName: exam.college.name,
      collegeAddress: exam.college.address,
      collegePhone: exam.college.contactPhone,
      examName: exam.name,
      examType: exam.examType,
      courseName: exam.course.name,
      courseCode: exam.course.code,
      sessionLabel: exam.session.label,
      academicYear: exam.academicYear,
      startDate: exam.startDate,
      endDate: exam.endDate,
      customLogoBuffer,
    };

    const scheduleRows = exam.schedules.map((s) => ({
      subjectCode: s.subject.code,
      subjectName: s.subject.name,
      examDate: s.examDate,
      startTime: s.startTime,
      endTime: s.endTime,
      roomLabel: s.room ? `${s.room.roomCode}` : s.roomNo,
      invigilatorName: s.invigilatorFaculty?.fullName ?? null,
      theoryMax: Number(s.theoryMaxMarks),
      theoryPass: Number(s.theoryPassMarks),
      internalMax: Number(s.internalMaxMarks),
      internalPass: Number(s.internalPassMarks),
      practicalMax: Number(s.practicalMaxMarks),
      practicalPass: Number(s.practicalPassMarks),
      maxMarks: Number(s.maxMarks),
      passMarks: Number(s.passMarks),
    }));

    if (type === "datesheet") {
      const pdf = await generateDateSheetPdf(baseMeta, scheduleRows);
      return new NextResponse(new Uint8Array(pdf), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `inline; filename="DateSheet_${exam.course.code}_${Date.now()}.pdf"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    if (type === "hallticket" || type === "halltickets-bulk") {
      const cards = exam.admitCards.filter((c) => {
        const allowed =
          c.eligibilityStatus === "ELIGIBLE" || c.eligibilityStatus === "CONDONED_BY_SUPER_ADMIN";
        if (!allowed || !c.hallTicketNo) return false;
        if (type === "hallticket") return c.studentId === studentId;
        return true;
      });
      if (cards.length === 0) {
        return NextResponse.json(
          { error: "No eligible Hall Ticket found. Run Check Eligibility & Generate Hall Tickets first." },
          { status: 404 }
        );
      }

      const pdf = await generateHallTicketsPdf(
        baseMeta,
        cards.map((c) => ({
          studentName: c.student.fullName,
          enrollmentNo: c.student.enrollmentNo,
          fatherName: c.student.guardianName,
          hallTicketNo: c.hallTicketNo!,
          seatNo: c.seatNo,
          eligibilityStatus: c.eligibilityStatus,
          theoryAttendancePct: c.theoryAttendancePct !== null ? Number(c.theoryAttendancePct) : null,
          practicalAttendancePct: c.practicalAttendancePct !== null ? Number(c.practicalAttendancePct) : null,
          condonationReason: c.condonationReason,
          verifyUrl: `${origin}/exams?verify=${encodeURIComponent(c.hallTicketNo!)}`,
        })),
        scheduleRows
      );
      return new NextResponse(new Uint8Array(pdf), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `inline; filename="HallTicket_${type === "hallticket" ? cards[0].hallTicketNo : exam.course.code}.pdf"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    if (type === "marksheet" || type === "marksheets-bulk") {
      const pubs = exam.results.filter((r) => (type === "marksheet" ? r.studentId === studentId : true));
      if (pubs.length === 0) {
        return NextResponse.json(
          { error: "No published results found yet. Compile & Publish Results first." },
          { status: 404 }
        );
      }
      const cardByStu = new Map(exam.admitCards.map((c) => [c.studentId, c]));

      const pdf = await generateMarksheetsPdf(
        baseMeta,
        pubs.map((pub) => {
          const bklsRaw = Array.isArray(pub.backlogSubjectsJson)
            ? (pub.backlogSubjectsJson as Array<{ code?: string; name?: string }>)
            : [];
          return {
            studentName: pub.student.fullName,
            enrollmentNo: pub.student.enrollmentNo,
            fatherName: pub.student.guardianName,
            hallTicketNo: cardByStu.get(pub.studentId)?.hallTicketNo ?? null,
            totalMarks: Number(pub.totalMarks),
            maxTotal: Number(pub.maxTotal),
            percentage: Number(pub.percentage),
            overallGrade: pub.overallGrade,
            overallDivision: pub.overallDivision || "—",
            classRank: pub.classRank,
            backlogCount: pub.backlogCount,
            backlogList: bklsRaw.map((b) => `${b.code || ""} ${b.name || ""}`.trim()).filter(Boolean),
            resultStatus: pub.resultStatus,
            publishedAt: pub.publishedAt,
            verifyUrl: `${origin}/exams?result=${encodeURIComponent(pub.id)}`,
            subjects: exam.schedules.map((sch) => {
              const m = sch.marks.find((mk) => mk.studentId === pub.studentId);
              return {
                subjectCode: sch.subject.code,
                subjectName: sch.subject.name,
                theoryMax: Number(sch.theoryMaxMarks),
                theoryPass: Number(sch.theoryPassMarks),
                theoryObtained: m?.theoryMarks !== null && m?.theoryMarks !== undefined ? Number(m.theoryMarks) : null,
                internalMax: Number(sch.internalMaxMarks),
                internalPass: Number(sch.internalPassMarks),
                internalObtained: m?.internalMarks !== null && m?.internalMarks !== undefined ? Number(m.internalMarks) : null,
                practicalMax: Number(sch.practicalMaxMarks),
                practicalPass: Number(sch.practicalPassMarks),
                practicalObtained: m?.practicalMarks !== null && m?.practicalMarks !== undefined ? Number(m.practicalMarks) : null,
                totalMax: Number(sch.maxMarks),
                totalPass: Number(sch.passMarks),
                totalObtained: m ? Number(m.marksObtained) : 0,
                grade: m?.grade ?? (m?.isAbsent ? "AB" : "—"),
                isAbsent: m?.isAbsent ?? false,
                resultStatus: m?.resultStatus ?? "ABSENT",
              };
            }),
          };
        })
      );

      return new NextResponse(new Uint8Array(pdf), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `inline; filename="Marksheet_${type === "marksheet" ? pubs[0].student.enrollmentNo : exam.course.code}.pdf"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    if (type === "tr") {
      const pdf = await generateTabulationRegisterPdf(
        baseMeta,
        exam.schedules.map((s) => ({
          code: s.subject.code,
          name: s.subject.name,
          maxMarks: Number(s.maxMarks),
        })),
        exam.results.map((pub) => {
          const subjectMarks: Record<string, string> = {};
          for (const sch of exam.schedules) {
            const m = sch.marks.find((mk) => mk.studentId === pub.studentId);
            subjectMarks[sch.subject.code] = !m
              ? "—"
              : m.isAbsent
                ? "AB"
                : `${Number(m.marksObtained)}${m.resultStatus === "FAIL" ? "*" : ""}`;
          }
          return {
            rank: pub.classRank,
            enrollmentNo: pub.student.enrollmentNo,
            studentName: pub.student.fullName,
            subjectMarks,
            totalMarks: Number(pub.totalMarks),
            maxTotal: Number(pub.maxTotal),
            percentage: Number(pub.percentage),
            division: pub.overallDivision || "—",
            backlogCount: pub.backlogCount,
            resultStatus: pub.resultStatus,
          };
        })
      );
      return new NextResponse(new Uint8Array(pdf), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `inline; filename="TabulationRegister_${exam.course.code}_${Date.now()}.pdf"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    return NextResponse.json({ error: "Invalid PDF type." }, { status: 400 });
  } catch (err) {
    return handleApiError(err);
  }
}
