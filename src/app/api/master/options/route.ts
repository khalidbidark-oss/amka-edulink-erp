import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { getAccessibleCollegeIds } from "@/lib/tenant";
import { ensureMultiOrgPhase2Schema } from "@/lib/org-bootstrap";
import {
  getEffectiveAcademicYears,
  getEffectiveDurationLabel,
} from "@/lib/course-duration";
import { computeBookBalance } from "@/lib/validators/phase3";

export const dynamic = "force-dynamic";

function ordinalYearLabel(year: number): string {
  if (year === 1) return "1st Year";
  if (year === 2) return "2nd Year";
  if (year === 3) return "3rd Year";
  return `${year}th Year`;
}

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    await ensureMultiOrgPhase2Schema();
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    const requestedCollegeId = req.nextUrl.searchParams.get("collegeId")?.trim() || null;

    // Determine allowed college scope
    let scopedCollegeIds: string[] | null = null;
    if (!isSuperAdmin) {
      if (ctx.role === "AGENT") {
        const agentIds = ctx.assignedCollegeIds.filter((id) => id && id !== "ALL");
        scopedCollegeIds = agentIds.length > 0 ? agentIds : null;
      } else {
        scopedCollegeIds = getAccessibleCollegeIds(ctx);
      }
    }

    // Optional collegeId filter (must remain inside user's allowed scope)
    if (requestedCollegeId && requestedCollegeId !== "ALL") {
      if (scopedCollegeIds && !scopedCollegeIds.includes(requestedCollegeId)) {
        scopedCollegeIds = ["__forbidden_none__"];
      } else {
        scopedCollegeIds = [requestedCollegeId];
      }
    }

    const collegeFilter = scopedCollegeIds ? { id: { in: scopedCollegeIds } } : {};
    const collegeRelFilter = scopedCollegeIds ? { collegeId: { in: scopedCollegeIds } } : {};

    const [
      colleges,
      sessions,
      courses,
      masterCourses,
      staffDepts,
      subjects,
      rooms,
      accountBooks,
      organizations,
      campuses,
      semesters,
      sections,
    ] = await Promise.all([
      db.college.findMany({
        where: { isActive: true, ...collegeFilter },
        orderBy: [{ isCentralIntake: "desc" }, { name: "asc" }],
        select: {
          id: true,
          name: true,
          code: true,
          city: true,
          state: true,
          isCentralIntake: true,
          isActive: true,
        },
      }),
      db.academicSession.findMany({
        where: {
          isActive: true,
          ...(scopedCollegeIds
            ? { OR: [{ collegeId: null }, { collegeId: { in: scopedCollegeIds } }] }
            : {}),
        },
        orderBy: [{ isCurrent: "desc" }, { label: "desc" }],
        select: {
          id: true,
          label: true,
          collegeId: true,
          isCurrent: true,
          isActive: true,
        },
      }),
      db.course.findMany({
        where: { isActive: true, ...collegeRelFilter },
        orderBy: [{ name: "asc" }, { code: "asc" }],
        include: {
          masterCourse: {
            select: {
              id: true,
              name: true,
              code: true,
              department: true,
              durationYears: true,
              durationLabel: true,
              durationNote: true,
            },
          },
        },
      }),
      db.masterCourse.findMany({
        where: { isActive: true },
        orderBy: [{ department: "asc" }, { name: "asc" }],
        select: {
          id: true,
          name: true,
          code: true,
          department: true,
          level: true,
          durationYears: true,
          durationLabel: true,
        },
      }),
      db.staffProfile.findMany({
        where: { isActive: true, ...collegeRelFilter },
        select: { department: true },
        distinct: ["department"],
      }),
      db.subject.findMany({
        where: { isActive: true, ...collegeRelFilter },
        orderBy: [{ academicYear: "asc" }, { name: "asc" }],
        select: {
          id: true,
          collegeId: true,
          courseId: true,
          masterCourseId: true,
          academicYear: true,
          code: true,
          name: true,
          subjectType: true,
        },
      }),
      db.collegeRoom.findMany({
        where: { isActive: true, ...collegeRelFilter },
        orderBy: [{ roomCode: "asc" }],
        select: {
          id: true,
          collegeId: true,
          roomCode: true,
          roomName: true,
          roomType: true,
          capacity: true,
        },
      }),
      db.accountBook.findMany({
        where: {
          isActive: true,
          ...(scopedCollegeIds
            ? { OR: [{ isTrustHq: true }, { collegeId: { in: scopedCollegeIds } }] }
            : {}),
        },
        orderBy: [{ isTrustHq: "desc" }, { isDefaultFeeAccount: "desc" }, { isDefault: "desc" }, { name: "asc" }],
        include: {
          college: { select: { id: true, name: true, code: true } },
          transactions: { select: { direction: true, amount: true } },
        },
      }),
      isSuperAdmin
        ? db.organization.findMany({
            where: { status: { not: "INACTIVE" } },
            select: { id: true, code: true, name: true, status: true, isPrimary: true },
            orderBy: [{ isPrimary: "desc" }, { name: "asc" }],
          })
        : ctx.organizationId
          ? db.organization.findMany({
              where: { id: ctx.organizationId },
              select: { id: true, code: true, name: true, status: true, isPrimary: true },
            })
          : Promise.resolve([]),
      db.campus.findMany({
        where: { isActive: true, ...collegeRelFilter },
        select: { id: true, collegeId: true, code: true, name: true, city: true, isMainCampus: true },
        orderBy: [{ isMainCampus: "desc" }, { name: "asc" }],
      }),
      db.semester.findMany({
        where: {
          isActive: true,
          ...(scopedCollegeIds
            ? { OR: [{ collegeId: null }, { collegeId: { in: scopedCollegeIds } }] }
            : {}),
        },
        select: { id: true, collegeId: true, courseId: true, semesterNumber: true, name: true },
        orderBy: [{ semesterNumber: "asc" }, { name: "asc" }],
      }),
      db.section.findMany({
        where: { isActive: true, ...collegeRelFilter },
        select: { id: true, collegeId: true, campusId: true, courseId: true, semesterId: true, name: true, capacity: true },
        orderBy: { name: "asc" },
      }),
    ]);

    const masterDeptSet = new Set<string>();
    const deptSet = new Set<string>();
    for (const mc of masterCourses) {
      if (mc.department?.trim()) {
        masterDeptSet.add(mc.department.trim());
        deptSet.add(mc.department.trim());
      }
    }
    for (const c of courses) {
      if (c.department?.trim()) deptSet.add(c.department.trim());
    }
    for (const s of staffDepts) {
      if (s.department?.trim()) deptSet.add(s.department.trim());
    }

    const seenMasterCodes = new Set<string>();
    const mappedMasterCourses = masterCourses
      .filter((mc) => {
        const key = mc.code.trim().toUpperCase();
        if (seenMasterCodes.has(key)) return false;
        seenMasterCodes.add(key);
        return true;
      })
      .map((mc) => {
        const years = Math.min(6, Math.max(1, mc.durationYears || 1));
        return {
          id: mc.id,
          full_course_name: mc.name,
          name: mc.name,
          course_code: mc.code,
          code: mc.code,
          department: mc.department,
          program_level: mc.level,
          duration_years: years,
          duration_label: mc.durationLabel,
          available_years: Array.from({ length: years }, (_, idx) => ({
            year: idx + 1,
            label: ordinalYearLabel(idx + 1),
          })),
        };
      });

    const seenCollegeCourseKeys = new Set<string>();
    const mappedCourses = courses
      .filter((c) => {
        const key = `${c.collegeId}::${c.masterCourseId || c.code.trim().toUpperCase()}`;
        if (seenCollegeCourseKeys.has(key)) return false;
        seenCollegeCourseKeys.add(key);
        return true;
      })
      .map((c) => {
      const durationYears = getEffectiveAcademicYears(c);
      const durationLabel = getEffectiveDurationLabel(c);
      const availableYears = Array.from({ length: durationYears }, (_, idx) => ({
        year: idx + 1,
        label: ordinalYearLabel(idx + 1),
      }));
      return {
        id: c.id,
        college_id: c.collegeId,
        master_course_id: c.masterCourseId,
        full_course_name: c.name,
        name: c.name,
        course_code: c.code,
        code: c.code,
        department: c.department,
        program_level: c.level,
        duration_years: durationYears,
        duration_label: durationLabel,
        intake_seats: c.totalSeats,
        available_years: availableYears,
      };
    });

    const mappedAccounts = accountBooks.map((b) => {
      const balance = computeBookBalance(
        Number(b.openingBalance),
        b.transactions.map((t) => ({ direction: t.direction, amount: Number(t.amount) }))
      );
      return {
        id: b.id,
        college_id: b.collegeId,
        college_name: b.college?.name ?? "AMKA HQ",
        college_code: b.college?.code ?? "HQ",
        account_name: b.name,
        account_type: b.bookType,
        bank_name: b.bankName,
        upi_id: b.upiId,
        is_trust_hq: b.isTrustHq,
        is_default: b.isDefault,
        is_default_fee_account: b.isDefaultFeeAccount,
        current_balance: Number(balance),
      };
    });

    return NextResponse.json(
      {
        colleges: colleges.map((c) => ({
          id: c.id,
          full_name: c.name,
          name: c.name,
          code: c.code,
          location: [c.city, c.state].filter(Boolean).join(", "),
          city: c.city,
          state: c.state,
          is_central_intake: c.isCentralIntake,
          is_active: c.isActive,
        })),
        academic_sessions: sessions.map((s) => ({
          id: s.id,
          label: s.label,
          collegeId: s.collegeId,
          is_current: s.isCurrent,
          is_active: s.isActive,
        })),
        college_courses: mappedCourses,
        master_departments: Array.from(masterDeptSet).sort((a, b) => a.localeCompare(b)),
        master_courses: mappedMasterCourses,
        departments: Array.from(deptSet).sort((a, b) => a.localeCompare(b)),
        course_subjects: ctx.role === "AGENT" ? [] : subjects.map((s) => ({
          id: s.id,
          college_id: s.collegeId,
          course_id: s.courseId,
          master_course_id: s.masterCourseId,
          academic_year: s.academicYear,
          code: s.code,
          name: s.name,
          subject_type: s.subjectType,
        })),
        college_rooms: ctx.role === "AGENT" ? [] : rooms.map((r) => ({
          id: r.id,
          college_id: r.collegeId,
          room_code: r.roomCode,
          room_name: r.roomName,
          room_type: r.roomType,
          capacity: r.capacity,
        })),
        cash_bank_accounts: ctx.role === "AGENT" ? [] : mappedAccounts,
        organizations,
        campuses: ctx.role === "AGENT" ? [] : campuses,
        semesters: ctx.role === "AGENT" ? [] : semesters,
        sections: ctx.role === "AGENT" ? [] : sections,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
