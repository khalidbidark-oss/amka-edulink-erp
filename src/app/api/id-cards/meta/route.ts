import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere, buildSelfCollegeWhere } from "@/lib/tenant";
import { computeEffectiveCardStatus } from "@/lib/id-cards-2026";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("idcards:read");
    const sp = req.nextUrl.searchParams;
    const requestedCollegeId = sp.get("collegeId")?.trim() || null;
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    const isStudent = ctx.role === "STUDENT";
    const baseWhere = buildCollegeWhere(ctx, requestedCollegeId);

    const [colleges, sessions, courses, cards, students, staff, templates] = await Promise.all([
      db.college.findMany({
        where: { isActive: true, ...buildSelfCollegeWhere(ctx) },
        orderBy: { name: "asc" },
        select: { id: true, name: true, code: true, address: true, contactPhone: true },
      }),
      db.academicSession.findMany({
        where: {
          isActive: true,
          ...(requestedCollegeId
            ? { OR: [{ collegeId: requestedCollegeId }, { collegeId: null }] }
            : {}),
        },
        orderBy: [{ isCurrent: "desc" }, { label: "desc" }],
        select: { id: true, label: true, isCurrent: true, collegeId: true },
      }),
      db.course.findMany({
        where: { isActive: true, ...baseWhere },
        orderBy: { name: "asc" },
        select: { id: true, name: true, code: true, collegeId: true, durationMonths: true },
      }),
      db.idCard.findMany({
        where: {
          ...baseWhere,
          ...(isStudent ? { studentId: ctx.studentProfileId ?? "__none__" } : {}),
        },
        orderBy: { issuedAt: "desc" },
        include: {
          college: { select: { id: true, code: true, name: true, address: true, contactPhone: true } },
          student: {
            select: {
              id: true,
              fullName: true,
              enrollmentNo: true,
              phone: true,
              bloodGroup: true,
              currentYear: true,
              photoKey: true,
              course: { select: { name: true, code: true } },
              session: { select: { label: true } },
              hostelAllocations: { where: { isActive: true }, select: { id: true, room: { select: { hostel: { select: { name: true } } } } }, take: 1 },
              transportAllocations: { where: { isActive: true }, select: { id: true, route: { select: { routeName: true } } }, take: 1 },
            },
          },
          staff: {
            select: {
              id: true,
              fullName: true,
              employeeCode: true,
              phone: true,
              designation: true,
              department: true,
              facultyCategory: true,
              bloodGroup: true,
              photoKey: true,
            },
          },
        },
      }),
      isStudent
        ? Promise.resolve([])
        : db.student.findMany({
            where: { status: "ACTIVE", ...baseWhere },
            orderBy: { fullName: "asc" },
            take: 600,
            select: {
              id: true,
              fullName: true,
              enrollmentNo: true,
              phone: true,
              bloodGroup: true,
              currentYear: true,
              collegeId: true,
              courseId: true,
              sessionId: true,
              photoKey: true,
              college: { select: { id: true, name: true, code: true } },
              course: { select: { id: true, name: true, code: true, masterCourseId: true } },
              session: { select: { id: true, label: true } },
              hostelAllocations: { where: { isActive: true }, select: { id: true }, take: 1 },
              transportAllocations: { where: { isActive: true }, select: { id: true }, take: 1 },
            },
          }),
      isStudent
        ? Promise.resolve([])
        : db.staffProfile.findMany({
            where: {
              isActive: true,
              status: "ACTIVE",
              ...(requestedCollegeId
                ? { OR: [{ collegeId: requestedCollegeId }, { collegeId: null }] }
                : ctx.role !== "SUPER_ADMIN" && ctx.collegeId
                  ? { OR: [{ collegeId: ctx.collegeId }, { collegeId: null }] }
                  : {}),
            },
            orderBy: { fullName: "asc" },
            select: {
              id: true,
              fullName: true,
              employeeCode: true,
              phone: true,
              designation: true,
              department: true,
              facultyCategory: true,
              bloodGroup: true,
              collegeId: true,
              photoKey: true,
              college: { select: { id: true, name: true, code: true } },
            },
          }),
      db.idCardTemplate.findMany({
        orderBy: [{ collegeId: "asc" }, { cardFor: "asc" }],
      }),
    ]);

    const enrichedCards = cards.map((c) => ({
      ...c,
      effectiveStatus: computeEffectiveCardStatus(c),
      hasPhoto: Boolean(c.student?.photoKey || c.staff?.photoKey),
      photoUrl: c.student?.photoKey
        ? `/api/students/${c.student.id}/photo`
        : c.staff?.photoKey
          ? `/api/faculty/${c.staff.id}/photo`
          : null,
    }));

    const activeStudentCardMap = new Map<string, (typeof enrichedCards)[0]>();
    const activeStaffCardMap = new Map<string, (typeof enrichedCards)[0]>();
    let totalActive = 0;
    let studentCardsIssued = 0;
    let staffCardsIssued = 0;
    let revokedOrReissued = 0;

    for (const c of enrichedCards) {
      if (c.effectiveStatus === "ACTIVE") {
        totalActive++;
        if (c.holderType === "STUDENT") {
          studentCardsIssued++;
          if (c.studentId && !activeStudentCardMap.has(c.studentId)) activeStudentCardMap.set(c.studentId, c);
        } else {
          staffCardsIssued++;
          if (c.staffId && !activeStaffCardMap.has(c.staffId)) activeStaffCardMap.set(c.staffId, c);
        }
      }
      if (c.effectiveStatus === "REVOKED" || c.effectiveStatus === "LOST" || c.issueType !== "NEW") {
        revokedOrReissued++;
      }
    }

    const studentsEnriched = students.map((s) => ({
      ...s,
      hasPhoto: Boolean(s.photoKey),
      photoUrl: s.photoKey ? `/api/students/${s.id}/photo` : null,
      isHosteller: s.hostelAllocations.length > 0,
      isBusRider: s.transportAllocations.length > 0,
      activeCard: activeStudentCardMap.get(s.id) ?? null,
    }));

    const staffEnriched = staff.map((f) => ({
      ...f,
      hasPhoto: Boolean(f.photoKey),
      photoUrl: f.photoKey ? `/api/faculty/${f.id}/photo` : null,
      activeCard: activeStaffCardMap.get(f.id) ?? null,
    }));

    const pendingStudents = studentsEnriched.filter((s) => !s.activeCard).length;

    return NextResponse.json(
      {
        isSuperAdmin,
        colleges,
        sessions,
        courses,
        cards: enrichedCards,
        students: studentsEnriched,
        staff: staffEnriched,
        templates,
        kpis: {
          totalActive,
          studentCardsIssued,
          staffCardsIssued,
          pendingStudents,
          revokedOrReissued,
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
