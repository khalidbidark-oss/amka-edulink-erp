import { NextRequest, NextResponse } from "next/server";
import { Prisma, UserRole } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { decryptSecret, maskAadhaar } from "@/lib/crypto";
import { detectProgramCategory, getProgramCategoryLabel } from "@/lib/registration-level";

export const dynamic = "force-dynamic";

const TX_OPTIONS = { maxWait: 10000, timeout: 25000 };

const ALLOWED_ROLES: UserRole[] = [
  UserRole.SUPER_ADMIN,
  UserRole.COLLEGE_ADMIN,
  UserRole.ADMISSION_STAFF,
];

/**
 * GET /api/approvals/students/[id]
 * Authenticated details endpoint returning decrypted Aadhaar strictly to SUPER_ADMIN / authorized staff.
 */
export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("leads:read");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    if (!isSuperAdmin && !ALLOWED_ROLES.includes(ctx.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await context.params;
    const lead = await db.lead.findUnique({
      where: { id },
      include: {
        college: { select: { id: true, name: true, code: true } },
        course: { select: { id: true, name: true, code: true, level: true } },
        application: { select: { id: true, applicationNo: true, status: true } },
      },
    });
    if (!lead) {
      return NextResponse.json({ error: "Registration record not found." }, { status: 404 });
    }
    if (!isSuperAdmin) {
      assertCollegeAccess(ctx, lead.collegeId);
    }

    let aadhaarNumber: string | null = null;
    if (lead.aadhaarEncrypted) {
      try {
        aadhaarNumber = decryptSecret(lead.aadhaarEncrypted);
      } catch {
        aadhaarNumber = null;
      }
    }

    const cat = detectProgramCategory(lead.course?.name, lead.course?.level);
    const referenceNo =
      lead.referenceNo ||
      `AMKA-${lead.createdAt.getFullYear()}-${lead.id.replace(/[^a-zA-Z0-9]/g, "").slice(-6).toUpperCase()}`;

    return NextResponse.json(
      {
        data: {
          id: lead.id,
          referenceNo,
          fullName: lead.fullName,
          fatherName: lead.fatherName,
          motherName: lead.motherName,
          dob: lead.dob ? lead.dob.toISOString().slice(0, 10) : null,
          phone: lead.phone,
          email: lead.email,
          tenthPercent: lead.tenthPercent !== null ? Number(lead.tenthPercent) : null,
          englishMarks: lead.englishMarks !== null ? Number(lead.englishMarks) : null,
          physicsMarks: lead.physicsMarks !== null ? Number(lead.physicsMarks) : null,
          chemistryMarks: lead.chemistryMarks !== null ? Number(lead.chemistryMarks) : null,
          biologyMarks: lead.biologyMarks !== null ? Number(lead.biologyMarks) : null,
          twelfthPercent: lead.twelfthPercent !== null ? Number(lead.twelfthPercent) : null,
          eligibilityStatus: lead.eligibilityStatus,
          neetRank: lead.neetRank,
          aadhaarNumber,
          aadhaarMasked: maskAadhaar(lead.aadhaarLast4),
          aadhaarAddress: lead.aadhaarAddress,
          notes: lead.notes,
          approvalStatus: lead.approvalStatus,
          rejectionReason: lead.rejectionReason,
          approvedStudentId: lead.approvedStudentId,
          reviewedAt: lead.reviewedAt,
          createdAt: lead.createdAt,
          college: lead.college,
          course: lead.course,
          programCategory: cat,
          programLevelLabel: getProgramCategoryLabel(cat),
          application: lead.application,
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

/**
 * DELETE /api/approvals/students/[id]
 * STRICTLY SUPER_ADMIN only — atomically deletes a Student Registration (Lead row),
 * safely nullifies Application.leadId so already-enrolled Students remain 100% intact,
 * and logs a full snapshot in Audit Logs.
 */
export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("leads:write");
    if (String(ctx.role ?? "").trim().toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin can delete registration entries." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const ipAddress = await getRequestIp();

    const result = await db.$transaction(async (tx) => {
      const existing = await tx.lead.findUnique({
        where: { id },
        include: {
          college: { select: { id: true, name: true, code: true } },
          course: { select: { id: true, name: true, code: true } },
          application: { select: { id: true, applicationNo: true } },
        },
      });
      if (!existing) {
        return { error: "Student registration not found.", status: 404 as const };
      }

      const referenceNo =
        existing.referenceNo ||
        `AMKA-${existing.createdAt.getFullYear()}-${existing.id.replace(/[^a-zA-Z0-9]/g, "").slice(-6).toUpperCase()}`;

      // Safely unlink any Application so official enrolled Student/Application records stay intact
      if (existing.application) {
        await tx.application.updateMany({
          where: { leadId: id },
          data: { leadId: null },
        });
      }

      const snapshot = {
        leadId: existing.id,
        referenceNo,
        fullName: existing.fullName,
        phone: existing.phone,
        email: existing.email,
        courseName: existing.course?.name ?? null,
        collegeName: existing.college?.name ?? null,
        approvalStatus: existing.approvalStatus,
        wasApprovedStudentKept: Boolean(existing.approvedStudentId || existing.application),
        approvedStudentId: existing.approvedStudentId ?? null,
        deletedBy: ctx.email,
        deletedAt: new Date().toISOString(),
      };

      await tx.auditLog.create({
        data: {
          collegeId: existing.collegeId,
          actorUserId: ctx.userId,
          actorEmail: ctx.email,
          actorRole: ctx.role,
          module: "APPROVALS",
          action: "DELETE_STUDENT_REGISTRATION",
          entityType: "Lead",
          entityId: existing.id,
          oldValue: snapshot as Prisma.InputJsonValue,
          newValue: { deleted: true } as Prisma.InputJsonValue,
          ipAddress,
        },
      });

      await tx.lead.delete({ where: { id } });

      return {
        referenceNo,
        fullName: existing.fullName,
        keptEnrolledStudent: Boolean(existing.approvedStudentId || existing.application),
      };
    }, TX_OPTIONS);

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json(
      {
        success: true,
        data: result,
        message: result.keptEnrolledStudent
          ? `Deleted registration inquiry ${result.referenceNo} (${result.fullName}). Enrolled student record kept intact.`
          : `Permanently deleted registration ${result.referenceNo} (${result.fullName}).`,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
