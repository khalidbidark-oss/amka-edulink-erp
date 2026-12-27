import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma, StudentStatus, VerificationStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { handleApiError, parsePagination } from "@/lib/api-response";
import { encryptSecret, maskAadhaar } from "@/lib/crypto";
import { buildAgentScopedWhere, resolveWriteCollegeId } from "@/lib/tenant";
import { getChecklistForStudent, TX_OPTIONS } from "@/lib/student-cleanup";
import { assignYearFeesToStudentInTx, formatYearLabel } from "@/lib/year-fees";

export const dynamic = "force-dynamic";

const directEnrollSchema = z.object({
  collegeId: z.string().trim().min(1, "College is required"),
  courseId: z.string().trim().min(1, "Course is required"),
  sessionId: z.string().trim().min(1, "Academic Session is required"),
  agentId: z.string().trim().optional().nullable().or(z.literal("")),
  enrollmentNo: z.string().trim().max(40).optional().or(z.literal("")),
  fullName: z.string().trim().min(2, "Full name is required").max(120),
  guardianName: z.string().trim().max(120).optional().or(z.literal("")),
  motherName: z.string().trim().max(120).optional().or(z.literal("")),
  dob: z.string().trim().optional().or(z.literal("")),
  gender: z.string().trim().max(24).optional().or(z.literal("")),
  bloodGroup: z.string().trim().max(10).optional().or(z.literal("")),
  currentSemester: z.string().trim().max(40).optional().or(z.literal("")),
  email: z.string().trim().toLowerCase().email().optional().or(z.literal("")),
  phone: z.string().trim().min(8, "Valid mobile / WhatsApp number required").max(20),
  address: z.string().trim().max(400).optional().or(z.literal("")),
  city: z.string().trim().max(80).optional().or(z.literal("")),
  state: z.string().trim().max(80).optional().or(z.literal("")),
  tenthPercent: z.coerce.number().min(0).max(100).optional().nullable(),
  twelfthPercent: z.coerce.number().min(0).max(100).optional().nullable(),
  neetRank: z.string().trim().max(40).optional().or(z.literal("")),
  aadhaar: z.string().trim().optional().or(z.literal("")),
  status: z.nativeEnum(StudentStatus).optional(),
  remarks: z.string().trim().max(500).optional().or(z.literal("")),
  currentYear: z.coerce.number().int().min(1).max(6).optional().default(1),
  isKarnatakaStudent: z.boolean().optional().nullable(),
  autoAssignFees: z.boolean().optional().default(true),
  tuitionDiscountAmount: z.coerce.number().min(0).max(5000000).optional().default(0),
  tuitionDiscountReason: z.string().trim().max(200).optional().or(z.literal("")),
  excludedFeeHeadIds: z.array(z.string()).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("students:read");
    if (ctx.role === "AGENT") {
      return NextResponse.json(
        { error: "Forbidden: agents must use /api/agent-portal/students." },
        { status: 403 }
      );
    }
    const { searchParams } = req.nextUrl;
    const { page, limit, skip, search } = parsePagination(searchParams);
    const requestedCollegeId = searchParams.get("collegeId")?.trim() || null;
    const courseId = searchParams.get("courseId")?.trim() || null;
    const sessionId = searchParams.get("sessionId")?.trim() || null;
    const status = searchParams.get("status")?.trim() as StudentStatus | null;
    const agentId = searchParams.get("agentId")?.trim() || null;

    const baseWhere = buildAgentScopedWhere(ctx, requestedCollegeId);
    const kpiBase = {
      ...buildAgentScopedWhere(ctx, null),
      ...(ctx.role === "STUDENT" ? { id: ctx.studentProfileId ?? "__none__" } : {}),
    };

    const where = {
      ...baseWhere,
      ...(ctx.role === "STUDENT" ? { id: ctx.studentProfileId ?? "__none__" } : {}),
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

    const [rows, total, totalEnrolled, activeStudents, graduatedWithdrawn, allChecklistRows] =
      await Promise.all([
        db.student.findMany({
          where,
          skip,
          take: limit,
          orderBy: { admittedAt: "desc" },
          select: {
            id: true,
            collegeId: true,
            courseId: true,
            sessionId: true,
            agentId: true,
            enrollmentNo: true,
            rollNo: true,
            fullName: true,
            guardianName: true,
            motherName: true,
            bloodGroup: true,
            currentSemester: true,
            currentYear: true,
            isKarnatakaStudent: true,
            email: true,
            phone: true,
            city: true,
            state: true,
            photoKey: true,
            docChecklist: true,
            aadhaarLast4: true,
            whatsappOptIn: true,
            status: true,
            admittedAt: true,
            college: { select: { id: true, name: true, code: true } },
            course: { select: { id: true, name: true, code: true, level: true } },
            session: { select: { id: true, label: true } },
            admissionSession: { select: { id: true, label: true } },
            agent: { select: { id: true, agentCode: true, agencyName: true } },
            documents: {
              select: { id: true, docType: true, verificationStatus: true },
            },
          },
        }),
        db.student.count({ where }),
        db.student.count({ where: kpiBase }),
        db.student.count({ where: { ...kpiBase, status: StudentStatus.ACTIVE } }),
        db.student.count({
          where: {
            ...kpiBase,
            status: {
              in: [
                StudentStatus.GRADUATED,
                StudentStatus.WITHDRAWN,
                StudentStatus.DROPPED,
              ],
            },
          },
        }),
        db.student.findMany({
          where: kpiBase,
          select: {
            docChecklist: true,
            course: { select: { name: true, level: true } },
          },
        }),
      ]);

    const pendingOriginalDocs = allChecklistRows.filter((s) => {
      const checklist = getChecklistForStudent(s.course.name, s.course.level);
      const map =
        s.docChecklist && typeof s.docChecklist === "object" && !Array.isArray(s.docChecklist)
          ? (s.docChecklist as Record<string, boolean>)
          : {};
      return checklist.some((item) => !map[item.key]);
    }).length;

    const data = rows.map((r) => {
      const checklist = getChecklistForStudent(r.course.name, r.course.level);
      const map =
        r.docChecklist && typeof r.docChecklist === "object" && !Array.isArray(r.docChecklist)
          ? (r.docChecklist as Record<string, boolean>)
          : {};
      const submittedOriginalCount = checklist.filter((item) => Boolean(map[item.key])).length;
      const verifiedScansCount = r.documents.filter(
        (d) => d.verificationStatus === VerificationStatus.APPROVED
      ).length;

      return {
        ...r,
        aadhaarMasked: maskAadhaar(r.aadhaarLast4),
        docsSummary: {
          submittedOriginalCount,
          requiredOriginalCount: checklist.length,
          verifiedScansCount,
          totalScansCount: r.documents.length,
        },
        photoUrl: r.photoKey ? `/api/students/${r.id}/photo` : null,
      };
    });

    return NextResponse.json(
      {
        data,
        summary: {
          totalEnrolled,
          activeStudents,
          pendingOriginalDocs,
          graduatedWithdrawn,
        },
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("admissions:confirm");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    if (
      !isSuperAdmin &&
      ctx.role !== "COLLEGE_ADMIN" &&
      ctx.role !== "ADMISSION_STAFF"
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const parsed = directEnrollSchema.parse(await req.json());
    const collegeId = resolveWriteCollegeId(ctx, parsed.collegeId);
    const ipAddress = await getRequestIp();

    let aadhaarEncrypted: string | null = null;
    let aadhaarLast4: string | null = null;
    if (parsed.aadhaar && parsed.aadhaar.trim().length > 0) {
      const clean = parsed.aadhaar.replace(/\D/g, "");
      if (clean.length !== 12) {
        return NextResponse.json(
          { error: "Aadhaar number must be exactly 12 digits." },
          { status: 400 }
        );
      }
      aadhaarEncrypted = encryptSecret(clean);
      aadhaarLast4 = clean.slice(-4);
    }

    const result = await db.$transaction(async (tx) => {
      const [college, course, session] = await Promise.all([
        tx.college.findUnique({ where: { id: collegeId }, select: { id: true, code: true, name: true } }),
        tx.course.findFirst({ where: { id: parsed.courseId, collegeId }, select: { id: true, code: true, name: true, totalSeats: true, filledSeats: true } }),
        tx.academicSession.findFirst({
          where: { id: parsed.sessionId, OR: [{ collegeId }, { collegeId: null }] },
          select: { id: true, label: true },
        }),
      ]);
      if (!college) return { error: "College not found.", status: 404 as const };
      if (!course) return { error: "Course does not belong to this college.", status: 400 as const };
      if (!session) return { error: "Academic session does not apply to this college.", status: 400 as const };

      let enrollmentNo = parsed.enrollmentNo?.trim() || "";
      if (!enrollmentNo) {
        const count = await tx.student.count({ where: { collegeId } });
        const yr = new Date().getFullYear();
        enrollmentNo = `${college.code}-${yr}-${String(count + 1).padStart(4, "0")}`;
        // Guard against gaps/collisions
        const exists = await tx.student.findUnique({
          where: { collegeId_enrollmentNo: { collegeId, enrollmentNo } },
          select: { id: true },
        });
        if (exists) {
          enrollmentNo = `${college.code}-${yr}-${Date.now().toString().slice(-5)}`;
        }
      } else {
        const dup = await tx.student.findUnique({
          where: { collegeId_enrollmentNo: { collegeId, enrollmentNo } },
          select: { id: true },
        });
        if (dup) {
          return { error: `Enrollment No. "${enrollmentNo}" already exists in this college.`, status: 409 as const };
        }
      }

      const safeEmail =
        parsed.email && parsed.email.trim().length > 0
          ? parsed.email.trim()
          : `${enrollmentNo.toLowerCase().replace(/[^a-z0-9]/g, "")}@student.amkaedulink.local`;

      const student = await tx.student.create({
        data: {
          collegeId,
          courseId: course.id,
          sessionId: session.id,
          agentId: parsed.agentId || null,
          enrollmentNo,
          fullName: parsed.fullName,
          guardianName: parsed.guardianName || null,
          motherName: parsed.motherName || null,
          dob: parsed.dob ? new Date(`${parsed.dob}T00:00:00.000Z`) : null,
          gender: parsed.gender || null,
          bloodGroup: parsed.bloodGroup || null,
          currentYear: parsed.currentYear ?? 1,
          currentSemester: parsed.currentSemester || formatYearLabel(parsed.currentYear ?? 1),
          admissionSessionId: session.id,
          isKarnatakaStudent: parsed.isKarnatakaStudent ?? null,
          email: safeEmail,
          phone: parsed.phone,
          address: parsed.address || null,
          city: parsed.city || null,
          state: parsed.state || null,
          tenthPercent: parsed.tenthPercent ?? null,
          twelfthPercent: parsed.twelfthPercent ?? null,
          neetRank: parsed.neetRank || null,
          aadhaarEncrypted,
          aadhaarLast4,
          status: parsed.status ?? StudentStatus.ACTIVE,
          remarks: parsed.remarks || null,
          whatsappOptIn: true,
        },
        include: {
          college: { select: { name: true, code: true } },
          course: { select: { name: true, code: true } },
          session: { select: { label: true } },
        },
      });

      const autoFees = parsed.autoAssignFees !== false
        ? await assignYearFeesToStudentInTx(tx, {
            studentId: student.id,
            collegeId,
            courseId: course.id,
            sessionId: session.id,
            yearNumber: parsed.currentYear ?? 1,
            isKarnatakaStudent: parsed.isKarnatakaStudent ?? null,
            excludedFeeHeadIds: parsed.excludedFeeHeadIds,
            tuitionDiscountAmount: parsed.tuitionDiscountAmount ?? 0,
            tuitionDiscountReason: parsed.tuitionDiscountReason || null,
          })
        : { assignedCount: 0, totalNetAmount: 0, yearLabel: formatYearLabel(parsed.currentYear ?? 1) };

      await Promise.all([
        tx.course.update({
          where: { id: course.id },
          data: { filledSeats: { increment: 1 } },
        }),
        tx.auditLog.create({
          data: {
            collegeId,
            actorUserId: ctx.userId,
            actorEmail: ctx.email,
            actorRole: ctx.role,
            module: "STUDENTS",
            action: "DIRECT_ENROLL_STUDENT",
            entityType: "Student",
            entityId: student.id,
            newValue: {
              enrollmentNo: student.enrollmentNo,
              fullName: student.fullName,
              collegeName: college.name,
              courseName: course.name,
              yearNumber: student.currentYear,
              autoFeeHeadsAssigned: autoFees.assignedCount,
              autoFeeTotal: autoFees.totalNetAmount,
            } as Prisma.InputJsonValue,
            ipAddress,
          },
        }),
      ]);

      return { data: student, autoFees };
    }, TX_OPTIONS);

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    const feeNote =
      result.autoFees.assignedCount > 0
        ? ` Assigned ${result.autoFees.assignedCount} ${result.autoFees.yearLabel} fee head(s) (₹${result.autoFees.totalNetAmount.toLocaleString("en-IN")}).`
        : "";

    return NextResponse.json(
      {
        success: true,
        data: result.data,
        autoFees: result.autoFees,
        message: `Enrolled ${result.data.fullName} (${result.data.enrollmentNo})!${feeNote}`,
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
