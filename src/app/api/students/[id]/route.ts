import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma, StudentStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { decryptSecret, encryptSecret, maskAadhaar } from "@/lib/crypto";
import { assertCollegeAccess, assertRecordOwnership, TenantAccessError } from "@/lib/tenant";
import {
  cleanupOrDeleteStudentInTx,
  getChecklistForStudent,
  TX_OPTIONS,
} from "@/lib/student-cleanup";

export const dynamic = "force-dynamic";

const updateStudentSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  guardianName: z.string().trim().max(120).optional().nullable().or(z.literal("")),
  motherName: z.string().trim().max(120).optional().nullable().or(z.literal("")),
  dob: z.string().trim().optional().nullable().or(z.literal("")),
  gender: z.string().trim().max(24).optional().nullable().or(z.literal("")),
  bloodGroup: z.string().trim().max(10).optional().nullable().or(z.literal("")),
  phone: z.string().trim().min(8).max(20).optional(),
  email: z.string().trim().toLowerCase().email().optional().or(z.literal("")),
  address: z.string().trim().max(400).optional().nullable().or(z.literal("")),
  city: z.string().trim().max(80).optional().nullable().or(z.literal("")),
  state: z.string().trim().max(80).optional().nullable().or(z.literal("")),
  enrollmentNo: z.string().trim().min(2).max(40).optional(),
  collegeId: z.string().trim().optional(),
  courseId: z.string().trim().optional(),
  sessionId: z.string().trim().optional(),
  currentSemester: z.string().trim().max(40).optional().nullable().or(z.literal("")),
  currentYear: z.coerce.number().int().min(1).max(6).optional(),
  isKarnatakaStudent: z.boolean().optional().nullable(),
  tenthPercent: z.coerce.number().min(0).max(100).optional().nullable(),
  twelfthPercent: z.coerce.number().min(0).max(100).optional().nullable(),
  neetRank: z.string().trim().max(40).optional().nullable().or(z.literal("")),
  agentId: z.string().trim().optional().nullable().or(z.literal("")),
  aadhaar: z.string().trim().optional().or(z.literal("")),
  status: z.nativeEnum(StudentStatus).optional(),
  remarks: z.string().trim().max(500).optional().nullable().or(z.literal("")),
  docChecklist: z.record(z.string(), z.boolean()).optional(),
});

/**
 * GET /api/students/[id]
 * Full Student 360° Profile payload (overview, documents, checklist, fee ledger,
 * hostel & transport allocations, ID cards, and linked counts).
 */
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("students:read");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    const revealAadhaar = req.nextUrl.searchParams.get("revealAadhaar") === "1";
    const { id } = await context.params;

    const student = await db.student.findUnique({
      where: { id },
      include: {
        college: { select: { id: true, name: true, code: true, contactPhone: true, contactEmail: true } },
        course: { select: { id: true, name: true, code: true, level: true } },
        session: { select: { id: true, label: true } },
        admissionSession: { select: { id: true, label: true } },
        agent: { select: { id: true, agentCode: true, agencyName: true } },
        application: { select: { id: true, applicationNo: true, status: true } },
        documents: {
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            docType: true,
            originalName: true,
            mimeType: true,
            sizeBytes: true,
            verificationStatus: true,
            rejectionReason: true,
            createdAt: true,
          },
        },
        studentFeeAssignments: {
          orderBy: [{ yearNumber: "asc" }, { createdAt: "desc" }],
          include: {
            session: { select: { id: true, label: true } },
            installments: {
              select: { amountDue: true, lateFine: true, amountPaid: true, status: true },
            },
          },
        },
        payments: {
          orderBy: { paidAt: "desc" },
          take: 25,
          select: {
            id: true,
            amount: true,
            method: true,
            status: true,
            paidAt: true,
            createdAt: true,
            receipt: { select: { id: true, receiptNo: true } },
          },
        },
        hostelAllocations: {
          orderBy: { createdAt: "desc" },
          take: 5,
          include: {
            room: {
              select: {
                roomNo: true,
                floor: true,
                hostel: { select: { name: true, type: true } },
              },
            },
          },
        },
        hostelGatePasses: {
          orderBy: { createdAt: "desc" },
          take: 8,
          select: {
            id: true,
            passNo: true,
            passType: true,
            destination: true,
            outDatetime: true,
            expectedReturnDatetime: true,
            status: true,
          },
        },
        transportAllocations: {
          orderBy: { createdAt: "desc" },
          take: 5,
          include: {
            route: { select: { routeName: true, routeCode: true } },
            stop: { select: { stopName: true } },
          },
        },
        idCards: {
          orderBy: { issuedAt: "desc" },
          take: 3,
          select: { id: true, cardNo: true, validUntil: true, issuedAt: true, status: true, qrToken: true },
        },
        resultPublications: {
          orderBy: { publishedAt: "desc" },
          take: 12,
          include: {
            exam: {
              select: {
                id: true,
                name: true,
                examType: true,
                academicYear: true,
                session: { select: { label: true } },
              },
            },
          },
        },
        bookIssues: {
          orderBy: { issuedAt: "desc" },
          take: 10,
          include: { copy: { include: { book: { select: { title: true } } } } },
        },
        assignmentSubmissions: {
          orderBy: { submittedAt: "desc" },
          take: 10,
          include: { assignment: { select: { title: true, maxMarks: true } } },
        },
      },
    });

    if (!student) {
      return NextResponse.json({ error: "Student not found." }, { status: 404 });
    }

    if (ctx.role === "STUDENT") {
      if (student.id !== ctx.studentProfileId) {
        throw new TenantAccessError("Forbidden: you can only view your own profile", 403);
      }
    } else if (!isSuperAdmin) {
      assertRecordOwnership(ctx, { collegeId: student.collegeId, agentId: student.agentId });
    }

    let decryptedAadhaar: string | null = null;
    if (revealAadhaar && student.aadhaarEncrypted && isSuperAdmin) {
      try {
        decryptedAadhaar = decryptSecret(student.aadhaarEncrypted);
      } catch {
        decryptedAadhaar = null;
      }
    }

    const checklistSchema = getChecklistForStudent(student.course.name, student.course.level);
    const paidPaymentsCount = student.payments.filter((p) => p.status === "CAPTURED").length;
    const activeHostelCount = student.hostelAllocations.filter((h) => h.isActive).length;
    const activeTransportCount = student.transportAllocations.filter((t) => t.isActive).length;

    const feeSummary = student.studentFeeAssignments.reduce(
      (acc, f) => {
        for (const i of f.installments) {
          const due = Number(i.amountDue) + Number(i.lateFine);
          const paid = Number(i.amountPaid);
          acc.totalBilled += due;
          acc.totalPaid += paid;
          acc.totalPending += Math.max(0, due - paid);
        }
        return acc;
      },
      { totalBilled: 0, totalPaid: 0, totalPending: 0 }
    );

    const { aadhaarEncrypted: _omit, ...safe } = student;
    void _omit;

    return NextResponse.json(
      {
        data: {
          ...safe,
          aadhaarMasked: maskAadhaar(student.aadhaarLast4),
          ...(decryptedAadhaar ? { aadhaarNumber: decryptedAadhaar } : {}),
          photoUrl: student.photoKey ? `/api/students/${student.id}/photo?v=${Date.now()}` : null,
          checklistSchema,
          feeSummary,
          linkedCounts: {
            paidPayments: paidPaymentsCount,
            totalFeePlans: student.studentFeeAssignments.length,
            activeHostel: activeHostelCount,
            activeTransport: activeTransportCount,
            documents: student.documents.length,
            hasApplication: Boolean(student.application),
            examResults: student.resultPublications.length,
            activeBooks: student.bookIssues.filter((b) => !b.returnedAt).length,
            lmsSubmissions: student.assignmentSubmissions.length,
          },
          results: student.resultPublications,
          libraryIssues: student.bookIssues,
          lmsSubmissions: student.assignmentSubmissions,
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("admissions:write");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    if (
      !isSuperAdmin &&
      ctx.role !== "COLLEGE_ADMIN" &&
      ctx.role !== "ADMISSION_STAFF"
    ) {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin, Admin, or Admission Handler can edit students." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const existing = await db.student.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Student not found." }, { status: 404 });
    }
    if (!isSuperAdmin) {
      assertCollegeAccess(ctx, existing.collegeId);
    }

    const parsed = updateStudentSchema.parse(await req.json());
    const ipAddress = await getRequestIp();

    const targetCollegeId =
      isSuperAdmin && parsed.collegeId ? parsed.collegeId : existing.collegeId;
    const targetCourseId = parsed.courseId || existing.courseId;
    const targetSessionId = parsed.sessionId || existing.sessionId;
    const targetEnrollmentNo =
      isSuperAdmin && parsed.enrollmentNo
        ? parsed.enrollmentNo.trim()
        : existing.enrollmentNo;

    if (
      targetCollegeId !== existing.collegeId ||
      targetEnrollmentNo !== existing.enrollmentNo
    ) {
      const dup = await db.student.findFirst({
        where: {
          id: { not: id },
          collegeId: targetCollegeId,
          enrollmentNo: targetEnrollmentNo,
        },
        select: { id: true },
      });
      if (dup) {
        return NextResponse.json(
          { error: `Enrollment No. "${targetEnrollmentNo}" already exists in this college.` },
          { status: 409 }
        );
      }
    }

    if (parsed.courseId || parsed.collegeId) {
      const courseCheck = await db.course.findFirst({
        where: { id: targetCourseId, collegeId: targetCollegeId },
        select: { id: true },
      });
      if (!courseCheck) {
        return NextResponse.json(
          { error: "Selected course does not belong to the selected college." },
          { status: 400 }
        );
      }
    }
    if (parsed.sessionId || parsed.collegeId) {
      const sessionCheck = await db.academicSession.findFirst({
        where: {
          id: targetSessionId,
          OR: [{ collegeId: targetCollegeId }, { collegeId: null }],
        },
        select: { id: true },
      });
      if (!sessionCheck) {
        return NextResponse.json(
          { error: "Selected session does not apply to this college." },
          { status: 400 }
        );
      }
    }

    let nextAadhaarEncrypted: string | undefined;
    let nextAadhaarLast4: string | undefined;
    if (parsed.aadhaar && parsed.aadhaar.trim().length > 0) {
      const clean = parsed.aadhaar.replace(/\D/g, "");
      if (clean.length !== 12) {
        return NextResponse.json(
          { error: "Aadhaar number must be exactly 12 digits." },
          { status: 400 }
        );
      }
      nextAadhaarEncrypted = encryptSecret(clean);
      nextAadhaarLast4 = clean.slice(-4);
    }

    const updated = await db.$transaction(async (tx) => {
      // Adjust course filledSeats if course changed
      if (targetCourseId !== existing.courseId) {
        const oldCourse = await tx.course.findUnique({
          where: { id: existing.courseId },
          select: { filledSeats: true },
        });
        if (oldCourse && oldCourse.filledSeats > 0) {
          await tx.course.update({
            where: { id: existing.courseId },
            data: { filledSeats: { decrement: 1 } },
          });
        }
        await tx.course.update({
          where: { id: targetCourseId },
          data: { filledSeats: { increment: 1 } },
        });
      }

      const stu = await tx.student.update({
        where: { id },
        data: {
          collegeId: targetCollegeId,
          courseId: targetCourseId,
          sessionId: targetSessionId,
          enrollmentNo: targetEnrollmentNo,
          ...(parsed.agentId !== undefined ? { agentId: parsed.agentId || null } : {}),
          ...(parsed.fullName !== undefined ? { fullName: parsed.fullName } : {}),
          ...(parsed.guardianName !== undefined ? { guardianName: parsed.guardianName || null } : {}),
          ...(parsed.motherName !== undefined ? { motherName: parsed.motherName || null } : {}),
          ...(parsed.dob !== undefined
            ? { dob: parsed.dob ? new Date(`${parsed.dob}T00:00:00.000Z`) : null }
            : {}),
          ...(parsed.gender !== undefined ? { gender: parsed.gender || null } : {}),
          ...(parsed.bloodGroup !== undefined ? { bloodGroup: parsed.bloodGroup || null } : {}),
          ...(parsed.currentSemester !== undefined ? { currentSemester: parsed.currentSemester || null } : {}),
          ...(parsed.currentYear !== undefined ? { currentYear: parsed.currentYear } : {}),
          ...(parsed.isKarnatakaStudent !== undefined ? { isKarnatakaStudent: parsed.isKarnatakaStudent } : {}),
          ...(parsed.phone !== undefined ? { phone: parsed.phone } : {}),
          ...(parsed.email !== undefined && parsed.email !== "" ? { email: parsed.email } : {}),
          ...(parsed.address !== undefined ? { address: parsed.address || null } : {}),
          ...(parsed.city !== undefined ? { city: parsed.city || null } : {}),
          ...(parsed.state !== undefined ? { state: parsed.state || null } : {}),
          ...(parsed.tenthPercent !== undefined ? { tenthPercent: parsed.tenthPercent } : {}),
          ...(parsed.twelfthPercent !== undefined ? { twelfthPercent: parsed.twelfthPercent } : {}),
          ...(parsed.neetRank !== undefined ? { neetRank: parsed.neetRank || null } : {}),
          ...(parsed.status !== undefined ? { status: parsed.status } : {}),
          ...(parsed.remarks !== undefined ? { remarks: parsed.remarks || null } : {}),
          ...(parsed.docChecklist !== undefined
            ? { docChecklist: parsed.docChecklist as Prisma.InputJsonValue }
            : {}),
          ...(nextAadhaarEncrypted
            ? { aadhaarEncrypted: nextAadhaarEncrypted, aadhaarLast4: nextAadhaarLast4 }
            : {}),
        },
        include: {
          college: { select: { id: true, name: true, code: true } },
          course: { select: { id: true, name: true, code: true, level: true } },
          session: { select: { id: true, label: true } },
          agent: { select: { id: true, agentCode: true, agencyName: true } },
        },
      });

      // Keep linked Application basic fields synced cleanly
      if (existing.applicationId) {
        await tx.application.updateMany({
          where: { id: existing.applicationId },
          data: {
            collegeId: targetCollegeId,
            courseId: targetCourseId,
            sessionId: targetSessionId,
            ...(parsed.fullName !== undefined ? { applicantName: parsed.fullName } : {}),
            ...(parsed.phone !== undefined ? { phone: parsed.phone } : {}),
            ...(parsed.email !== undefined && parsed.email !== "" ? { email: parsed.email } : {}),
          },
        });
      }

      await tx.auditLog.create({
        data: {
          collegeId: targetCollegeId,
          actorUserId: ctx.userId,
          actorEmail: ctx.email,
          actorRole: ctx.role,
          module: "STUDENTS",
          action: parsed.docChecklist ? "UPDATE_STUDENT_CHECKLIST" : "UPDATE_STUDENT",
          entityType: "Student",
          entityId: id,
          oldValue: {
            fullName: existing.fullName,
            enrollmentNo: existing.enrollmentNo,
            status: existing.status,
          } as Prisma.InputJsonValue,
          newValue: {
            fullName: stu.fullName,
            enrollmentNo: stu.enrollmentNo,
            status: stu.status,
          } as Prisma.InputJsonValue,
          ipAddress,
        },
      });

      return stu;
    }, TX_OPTIONS);

    const { aadhaarEncrypted: _omit, ...safe } = updated;
    void _omit;

    return NextResponse.json({
      success: true,
      data: { ...safe, aadhaarMasked: maskAadhaar(updated.aadhaarLast4) },
      message: "Student profile updated successfully.",
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("admissions:write");
    if (String(ctx.role ?? "").trim().toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin can delete or withdraw enrolled students." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    let mode: "permanent" | "deactivate" | "force_delete" = "permanent";
    let reason = req.nextUrl.searchParams.get("reason") ?? "";
    const qsMode = req.nextUrl.searchParams.get("mode");
    if (qsMode === "deactivate" || qsMode === "force_delete") mode = qsMode;
    try {
      const body = await req.json();
      if (body?.mode === "deactivate" || body?.mode === "force_delete" || body?.mode === "permanent") {
        mode = body.mode;
      }
      if (typeof body?.reason === "string") reason = body.reason.trim();
    } catch {
      // Allow query-param calls
    }

    if (mode === "force_delete" && reason.length < 3) {
      return NextResponse.json(
        { error: "Please provide a mandatory reason (min 3 characters) for Force Permanent Delete." },
        { status: 400 }
      );
    }

    const ipAddress = await getRequestIp();

    const result = await db.$transaction(async (tx) => {
      return cleanupOrDeleteStudentInTx(tx, {
        studentId: id,
        mode,
        reason,
        actor: { userId: ctx.userId, email: ctx.email, role: ctx.role },
        ipAddress,
      });
    }, TX_OPTIONS);

    if ("error" in result) {
      return NextResponse.json(
        {
          error: result.error,
          requiresForce: "requiresForce" in result ? result.requiresForce : false,
          counts: "counts" in result ? result.counts : undefined,
        },
        { status: result.status }
      );
    }

    return NextResponse.json({
      success: true,
      data: result,
      message:
        result.action === "deactivated"
          ? `Student ${result.fullName} (${result.enrollmentNo}) marked Withdrawn and hostel/transport allocations freed. Financial records preserved.`
          : `Student ${result.fullName} (${result.enrollmentNo}) permanently deleted and linked allocations cleaned up.`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
