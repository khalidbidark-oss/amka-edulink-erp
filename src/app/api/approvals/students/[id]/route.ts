import { NextRequest, NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { decryptSecret, maskAadhaar } from "@/lib/crypto";
import { detectProgramCategory, getProgramCategoryLabel } from "@/lib/registration-level";

export const dynamic = "force-dynamic";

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
