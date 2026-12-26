import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ApplicationStatus, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { decryptSecret, encryptSecret, maskAadhaar } from "@/lib/crypto";
import { assertCollegeAccess, assertRecordOwnership, TenantAccessError } from "@/lib/tenant";
import { computeMeritScore } from "@/lib/validators/phase2";
import { cleanupOrDeleteStudentInTx, TX_OPTIONS } from "@/lib/student-cleanup";

export const dynamic = "force-dynamic";

const editApplicationSchema = z.object({
  applicantName: z.string().trim().min(2).max(120).optional(),
  guardianName: z.string().trim().max(120).optional().nullable().or(z.literal("")),
  motherName: z.string().trim().max(120).optional().nullable().or(z.literal("")),
  dob: z.string().trim().optional().nullable().or(z.literal("")),
  gender: z.string().trim().max(24).optional().nullable().or(z.literal("")),
  phone: z.string().trim().min(8).max(20).optional(),
  email: z.string().trim().toLowerCase().email().optional(),
  collegeId: z.string().trim().optional(),
  courseId: z.string().trim().optional(),
  sessionId: z.string().trim().optional(),
  agentId: z.string().trim().optional().nullable().or(z.literal("")),
  address: z.string().trim().max(400).optional().nullable().or(z.literal("")),
  city: z.string().trim().max(80).optional().nullable().or(z.literal("")),
  state: z.string().trim().max(80).optional().nullable().or(z.literal("")),
  pincode: z.string().trim().max(12).optional().nullable().or(z.literal("")),
  category: z.string().trim().max(40).optional().nullable().or(z.literal("")),
  tenthPercent: z.coerce.number().min(0).max(100).optional().nullable(),
  englishMarks: z.coerce.number().min(0).max(100).optional().nullable(),
  physicsMarks: z.coerce.number().min(0).max(100).optional().nullable(),
  chemistryMarks: z.coerce.number().min(0).max(100).optional().nullable(),
  biologyMarks: z.coerce.number().min(0).max(100).optional().nullable(),
  twelfthPercent: z.coerce.number().min(0).max(100).optional().nullable(),
  entranceScore: z.coerce.number().min(0).max(1000).optional().nullable(),
  neetRank: z.string().trim().max(40).optional().nullable().or(z.literal("")),
  aadhaar: z.string().trim().optional().or(z.literal("")),
  status: z.nativeEnum(ApplicationStatus).optional(),
  remarks: z.string().trim().max(500).optional().nullable().or(z.literal("")),
  currentStep: z.coerce.number().int().min(1).max(4).optional(),
  consentAccepted: z.boolean().optional(),
  whatsappOptIn: z.boolean().optional(),
  submit: z.boolean().optional(),
});

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("admissions:read");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    const revealAadhaar = req.nextUrl.searchParams.get("revealAadhaar") === "1";
    const { id } = await context.params;

    const app = await db.application.findUnique({
      where: { id },
      include: {
        college: { select: { id: true, name: true, code: true } },
        course: { select: { id: true, name: true, code: true, totalSeats: true, filledSeats: true } },
        session: { select: { id: true, label: true } },
        agent: { select: { id: true, agentCode: true, agencyName: true } },
        student: { select: { id: true, enrollmentNo: true, status: true } },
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
            verifiedAt: true,
            createdAt: true,
          },
        },
      },
    });
    if (!app) return NextResponse.json({ error: "Application not found" }, { status: 404 });

    if (ctx.role === "STUDENT") {
      assertCollegeAccess(ctx, app.collegeId);
      if (app.email !== ctx.email && app.student?.id !== ctx.studentProfileId) {
        throw new TenantAccessError("Forbidden: you can only view your own application", 403);
      }
    } else if (!isSuperAdmin) {
      assertRecordOwnership(ctx, { collegeId: app.collegeId, agentId: app.agentId });
    }

    let decryptedAadhaar: string | null = null;
    if (
      revealAadhaar &&
      app.aadhaarEncrypted &&
      ["SUPER_ADMIN", "COLLEGE_ADMIN", "ADMISSION_STAFF"].includes(ctx.role)
    ) {
      try {
        decryptedAadhaar = decryptSecret(app.aadhaarEncrypted);
      } catch {
        decryptedAadhaar = null;
      }
    }

    const { aadhaarEncrypted: _omit, ...safeApp } = app;
    void _omit;

    return NextResponse.json(
      {
        data: {
          ...safeApp,
          aadhaarMasked: maskAadhaar(app.aadhaarLast4),
          ...(decryptedAadhaar ? { aadhaarNumber: decryptedAadhaar } : {}),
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
    const { id } = await context.params;
    const existing = await db.application.findUnique({
      where: { id },
      include: { student: { select: { id: true, courseId: true } } },
    });
    if (!existing) return NextResponse.json({ error: "Application not found" }, { status: 404 });

    if (ctx.role === "STUDENT") {
      assertCollegeAccess(ctx, existing.collegeId);
      if (existing.email !== ctx.email) {
        throw new TenantAccessError("Forbidden", 403);
      }
    } else if (!isSuperAdmin) {
      assertRecordOwnership(ctx, { collegeId: existing.collegeId, agentId: existing.agentId });
    }

    const body = await req.json();
    const parsed = editApplicationSchema.parse(body);

    const targetCollegeId =
      isSuperAdmin && parsed.collegeId ? parsed.collegeId : existing.collegeId;
    const targetCourseId = parsed.courseId || existing.courseId;
    const targetSessionId = parsed.sessionId || existing.sessionId;

    // Validate College/Course/Session relationships if changed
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
          { error: "Selected academic session does not apply to this college." },
          { status: 400 }
        );
      }
    }

    // Validate optional Aadhaar update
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

    // Auto-calculate 12th % from E/P/C/B if all 4 are supplied
    const e = parsed.englishMarks !== undefined ? parsed.englishMarks : (existing.englishMarks ? Number(existing.englishMarks) : null);
    const p = parsed.physicsMarks !== undefined ? parsed.physicsMarks : (existing.physicsMarks ? Number(existing.physicsMarks) : null);
    const c = parsed.chemistryMarks !== undefined ? parsed.chemistryMarks : (existing.chemistryMarks ? Number(existing.chemistryMarks) : null);
    const b = parsed.biologyMarks !== undefined ? parsed.biologyMarks : (existing.biologyMarks ? Number(existing.biologyMarks) : null);

    let twelfthPercent =
      parsed.twelfthPercent !== undefined
        ? parsed.twelfthPercent
        : existing.twelfthPercent
          ? Number(existing.twelfthPercent)
          : null;
    if (
      (parsed.englishMarks !== undefined ||
        parsed.physicsMarks !== undefined ||
        parsed.chemistryMarks !== undefined ||
        parsed.biologyMarks !== undefined) &&
      e !== null && p !== null && c !== null && b !== null
    ) {
      twelfthPercent = Math.round(((e + p + c + b) / 400) * 10000) / 100;
    }

    const tenthPercent =
      parsed.tenthPercent !== undefined
        ? parsed.tenthPercent
        : existing.tenthPercent
          ? Number(existing.tenthPercent)
          : null;
    const entranceScore =
      parsed.entranceScore !== undefined
        ? parsed.entranceScore
        : existing.entranceScore
          ? Number(existing.entranceScore)
          : null;
    const meritScore = computeMeritScore({ tenthPercent, twelfthPercent, entranceScore });

    const nextStatus = parsed.submit
      ? ApplicationStatus.SUBMITTED
      : parsed.status ?? existing.status;

    const updated = await db.$transaction(async (tx) => {
      const app = await tx.application.update({
        where: { id },
        data: {
          collegeId: targetCollegeId,
          courseId: targetCourseId,
          sessionId: targetSessionId,
          ...(parsed.agentId !== undefined ? { agentId: parsed.agentId || null } : {}),
          ...(parsed.currentStep !== undefined ? { currentStep: parsed.currentStep } : {}),
          ...(parsed.applicantName !== undefined ? { applicantName: parsed.applicantName } : {}),
          ...(parsed.email !== undefined ? { email: parsed.email } : {}),
          ...(parsed.phone !== undefined ? { phone: parsed.phone } : {}),
          ...(parsed.dob !== undefined ? { dob: parsed.dob ? new Date(`${parsed.dob}T00:00:00.000Z`) : null } : {}),
          ...(parsed.gender !== undefined ? { gender: parsed.gender || null } : {}),
          ...(parsed.guardianName !== undefined ? { guardianName: parsed.guardianName || null } : {}),
          ...(parsed.motherName !== undefined ? { motherName: parsed.motherName || null } : {}),
          ...(parsed.address !== undefined ? { address: parsed.address || null } : {}),
          ...(parsed.city !== undefined ? { city: parsed.city || null } : {}),
          ...(parsed.state !== undefined ? { state: parsed.state || null } : {}),
          ...(parsed.pincode !== undefined ? { pincode: parsed.pincode || null } : {}),
          ...(parsed.category !== undefined ? { category: parsed.category || null } : {}),
          ...(nextAadhaarEncrypted ? { aadhaarEncrypted: nextAadhaarEncrypted, aadhaarLast4: nextAadhaarLast4 } : {}),
          tenthPercent,
          englishMarks: e,
          physicsMarks: p,
          chemistryMarks: c,
          biologyMarks: b,
          twelfthPercent,
          entranceScore,
          meritScore,
          ...(parsed.neetRank !== undefined ? { neetRank: parsed.neetRank || null } : {}),
          ...(parsed.remarks !== undefined ? { remarks: parsed.remarks || null } : {}),
          status: nextStatus,
          ...(parsed.consentAccepted !== undefined
            ? {
                consentAccepted: parsed.consentAccepted,
                consentPolicyVer: parsed.consentAccepted ? "v1.0" : null,
                consentAt: parsed.consentAccepted ? new Date() : null,
              }
            : {}),
          ...(parsed.whatsappOptIn !== undefined ? { whatsappOptIn: parsed.whatsappOptIn } : {}),
          ...(parsed.submit ? { submittedAt: new Date(), currentStep: 4 } : {}),
        },
        include: {
          college: { select: { id: true, name: true, code: true } },
          course: { select: { id: true, name: true, code: true } },
          session: { select: { id: true, label: true } },
        },
      });

      // Automatically keep linked Enrolled Student synced if application is CONFIRMED!
      if (existing.student) {
        await tx.student.update({
          where: { id: existing.student.id },
          data: {
            collegeId: targetCollegeId,
            courseId: targetCourseId,
            sessionId: targetSessionId,
            agentId: parsed.agentId !== undefined ? parsed.agentId || null : undefined,
            ...(parsed.applicantName !== undefined ? { fullName: parsed.applicantName } : {}),
            ...(parsed.email !== undefined ? { email: parsed.email } : {}),
            ...(parsed.phone !== undefined ? { phone: parsed.phone } : {}),
            ...(parsed.dob !== undefined ? { dob: parsed.dob ? new Date(`${parsed.dob}T00:00:00.000Z`) : null } : {}),
            ...(parsed.gender !== undefined ? { gender: parsed.gender || null } : {}),
            ...(parsed.guardianName !== undefined ? { guardianName: parsed.guardianName || null } : {}),
            ...(parsed.motherName !== undefined ? { motherName: parsed.motherName || null } : {}),
            ...(parsed.address !== undefined ? { address: parsed.address || null } : {}),
            ...(parsed.city !== undefined ? { city: parsed.city || null } : {}),
            ...(parsed.state !== undefined ? { state: parsed.state || null } : {}),
            ...(nextAadhaarEncrypted ? { aadhaarEncrypted: nextAadhaarEncrypted, aadhaarLast4: nextAadhaarLast4 } : {}),
            tenthPercent,
            twelfthPercent,
            ...(parsed.neetRank !== undefined ? { neetRank: parsed.neetRank || null } : {}),
          },
        });
      }

      return app;
    }, TX_OPTIONS);

    await writeAuditLog({
      ctx,
      collegeId: targetCollegeId,
      module: "ADMISSIONS",
      action: existing.student ? "UPDATE_CONFIRMED_APPLICATION_SYNCED" : "UPDATE_APPLICATION",
      entityType: "Application",
      entityId: id,
      oldValue: { applicantName: existing.applicantName, status: existing.status, courseId: existing.courseId },
      newValue: { applicantName: updated.applicantName, status: updated.status, courseId: updated.courseId, syncedStudent: Boolean(existing.student) },
      ipAddress: await getRequestIp(),
    });

    const { aadhaarEncrypted: _omit, ...safe } = updated;
    void _omit;

    return NextResponse.json({
      data: { ...safe, aadhaarMasked: maskAadhaar(updated.aadhaarLast4) },
      message: existing.student
        ? "Application updated and linked enrolled student record synced."
        : "Application updated cleanly.",
    });
  } catch (err) {
    return handleApiError(err);
  }
}

/**
 * DELETE /api/admissions/[id]
 * STRICTLY SUPER_ADMIN only — safely deletes an application.
 * - mode="only" (default): unlinks Student.applicationId so enrolled Student stays intact.
 * - mode="with_student": deletes application AND linked test Student atomically (frees hostel/transport, clears test fees).
 */
export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("admissions:write");
    if (String(ctx.role ?? "").trim().toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin can delete admission applications." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    let mode: "only" | "with_student" =
      req.nextUrl.searchParams.get("mode") === "with_student" ? "with_student" : "only";
    let reason = req.nextUrl.searchParams.get("reason") ?? "";
    try {
      const body = await req.json();
      if (body?.mode === "with_student") mode = "with_student";
      if (typeof body?.reason === "string") reason = body.reason;
    } catch {
      // Allow query-param calls
    }

    const ipAddress = await getRequestIp();

    const result = await db.$transaction(async (tx) => {
      const existing = await tx.application.findUnique({
        where: { id },
        include: {
          college: { select: { name: true } },
          course: { select: { name: true } },
          student: { select: { id: true, enrollmentNo: true, fullName: true } },
        },
      });
      if (!existing) {
        return { error: "Application not found.", status: 404 as const };
      }

      if (existing.student) {
        if (mode === "with_student") {
          const delStu = await cleanupOrDeleteStudentInTx(tx, {
            studentId: existing.student.id,
            mode: "force_delete",
            reason: reason || `Deleted alongside application ${existing.applicationNo}`,
            actor: { userId: ctx.userId, email: ctx.email, role: ctx.role },
            ipAddress,
          });
          if ("error" in delStu) {
            return { error: delStu.error, status: delStu.status };
          }
        } else {
          // Keep Student record intact!
          await tx.student.update({
            where: { id: existing.student.id },
            data: { applicationId: null },
          });
        }
      }

      await tx.auditLog.create({
        data: {
          collegeId: existing.collegeId,
          actorUserId: ctx.userId,
          actorEmail: ctx.email,
          actorRole: ctx.role,
          module: "ADMISSIONS",
          action: "DELETE_APPLICATION",
          entityType: "Application",
          entityId: existing.id,
          oldValue: {
            applicationNo: existing.applicationNo,
            applicantName: existing.applicantName,
            collegeName: existing.college.name,
            courseName: existing.course.name,
            status: existing.status,
            mode,
            linkedStudent: existing.student?.enrollmentNo ?? null,
          } as Prisma.InputJsonValue,
          newValue: { deleted: true, reason: reason || null } as Prisma.InputJsonValue,
          ipAddress,
        },
      });

      await tx.application.delete({ where: { id } });

      return {
        applicationNo: existing.applicationNo,
        applicantName: existing.applicantName,
        keptStudent: Boolean(existing.student && mode === "only"),
        deletedStudent: Boolean(existing.student && mode === "with_student"),
      };
    }, TX_OPTIONS);

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({
      success: true,
      data: result,
      message: result.deletedStudent
        ? `Deleted application ${result.applicationNo} and its linked test student.`
        : result.keptStudent
          ? `Deleted application ${result.applicationNo}. Enrolled student record kept intact.`
          : `Deleted application ${result.applicationNo}.`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
