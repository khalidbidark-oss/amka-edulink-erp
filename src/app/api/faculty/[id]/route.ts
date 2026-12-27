import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { FacultyCategory, FacultyStatus, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { decryptSecret, encryptSecret, maskAadhaar } from "@/lib/crypto";
import { assertCollegeAccess } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const TX_OPTIONS = { maxWait: 10000, timeout: 25000 };

const patchFacultySchema = z.object({
  employeeCode: z.string().trim().min(2).max(32).optional(),
  salutation: z.string().trim().max(16).optional().nullable().or(z.literal("")),
  fullName: z.string().trim().min(2).max(120).optional(),
  gender: z.string().trim().max(24).optional().nullable().or(z.literal("")),
  dob: z.string().trim().optional().nullable().or(z.literal("")),
  bloodGroup: z.string().trim().max(10).optional().nullable().or(z.literal("")),
  facultyCategory: z.nativeEnum(FacultyCategory).optional(),
  designation: z.string().trim().min(2).max(100).optional(),
  department: z.string().trim().min(2).max(100).optional(),
  collegeId: z.string().trim().optional().nullable().or(z.literal("")),
  qualification: z.string().trim().min(1).max(140).optional(),
  specialization: z.string().trim().max(160).optional().nullable().or(z.literal("")),
  experienceYears: z.coerce.number().min(0).max(70).optional().nullable(),
  joiningDate: z.string().trim().optional().or(z.literal("")),
  employmentType: z.string().trim().max(40).optional(),
  councilRegNo: z.string().trim().max(80).optional().nullable().or(z.literal("")),
  phone: z.string().trim().min(8).max(20).optional(),
  email: z.string().trim().toLowerCase().email().optional().or(z.literal("")),
  address: z.string().trim().max(400).optional().nullable().or(z.literal("")),
  aadhaar: z.string().trim().optional().or(z.literal("")),
  panNumber: z.string().trim().toUpperCase().max(20).optional().nullable().or(z.literal("")),
  bankName: z.string().trim().max(100).optional().nullable().or(z.literal("")),
  bankAccountNo: z.string().trim().max(40).optional().nullable().or(z.literal("")),
  bankIfsc: z.string().trim().toUpperCase().max(20).optional().nullable().or(z.literal("")),
  monthlySalary: z.coerce.number().min(0).max(10000000).optional().nullable(),
  bio: z.string().trim().max(1000).optional().nullable().or(z.literal("")),
  showOnWebsite: z.boolean().optional(),
  displayOrder: z.coerce.number().int().min(1).max(9999).optional(),
  status: z.nativeEnum(FacultyStatus).optional(),
  courseAssignments: z
    .array(
      z.object({
        courseId: z.string().trim().optional().nullable(),
        masterCourseId: z.string().trim().optional().nullable(),
        subjectsTaught: z.string().trim().max(240).optional().nullable(),
      })
    )
    .optional(),
});

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("attendance:read");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    const revealAadhaar = req.nextUrl.searchParams.get("revealAadhaar") === "1";
    const { id } = await context.params;

    const staff = await db.staffProfile.findUnique({
      where: { id },
      include: {
        college: { select: { id: true, name: true, code: true, contactPhone: true } },
        user: { select: { id: true, email: true, role: true, isActive: true } },
        facultyCourses: {
          include: {
            course: { select: { id: true, name: true, code: true, collegeId: true } },
            masterCourse: { select: { id: true, name: true, code: true } },
          },
        },
        facultyDocuments: {
          orderBy: { createdAt: "desc" },
        },
        idCards: {
          orderBy: { issuedAt: "desc" },
          take: 3,
          select: { id: true, cardNo: true, validUntil: true, issuedAt: true },
        },
        salaryStructure: true,
        leaveRequests: { orderBy: { createdAt: "desc" }, take: 5 },
        _count: {
          select: {
            payslips: true,
            timetableSlots: true,
            staffAttendance: true,
            leaveRequests: true,
          },
        },
      },
    });
    if (!staff) {
      return NextResponse.json({ error: "Faculty profile not found." }, { status: 404 });
    }
    if (!isSuperAdmin && staff.collegeId) {
      assertCollegeAccess(ctx, staff.collegeId);
    }

    let decryptedAadhaar: string | null = null;
    if (revealAadhaar && isSuperAdmin && staff.aadhaarEncrypted) {
      try {
        decryptedAadhaar = decryptSecret(staff.aadhaarEncrypted);
      } catch {
        decryptedAadhaar = null;
      }
    }

    const canSeeFinancials =
      isSuperAdmin || ctx.role === "COLLEGE_ADMIN" || ctx.role === "ACCOUNTANT";

    const { aadhaarEncrypted: _a, ...rest } = staff;
    void _a;

    return NextResponse.json(
      {
        data: {
          ...rest,
          experienceYears: staff.experienceYears !== null ? Number(staff.experienceYears) : null,
          monthlySalary: canSeeFinancials && staff.monthlySalary !== null ? Number(staff.monthlySalary) : null,
          panNumber: canSeeFinancials ? staff.panNumber : null,
          bankName: canSeeFinancials ? staff.bankName : null,
          bankAccountNo: canSeeFinancials ? staff.bankAccountNo : null,
          bankIfsc: canSeeFinancials ? staff.bankIfsc : null,
          aadhaarMasked: maskAadhaar(staff.aadhaarLast4),
          ...(decryptedAadhaar ? { aadhaarNumber: decryptedAadhaar } : {}),
          photoUrl: staff.photoKey ? `/api/faculty/${staff.id}/photo?v=${staff.updatedAt.getTime()}` : null,
          linkedCounts: {
            hasSalaryStructure: Boolean(staff.salaryStructure),
            payslips: staff._count.payslips,
            timetableSlots: staff._count.timetableSlots,
            attendance: staff._count.staffAttendance,
            leaves: staff._count.leaveRequests,
          },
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
    const ctx = await requirePermission("users:write");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    if (!isSuperAdmin && ctx.role !== "COLLEGE_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await context.params;
    const existing = await db.staffProfile.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Faculty profile not found." }, { status: 404 });
    }
    if (!isSuperAdmin && existing.collegeId) {
      assertCollegeAccess(ctx, existing.collegeId);
    }

    const parsed = patchFacultySchema.parse(await req.json());
    const nextCollegeId =
      parsed.collegeId !== undefined
        ? isSuperAdmin
          ? parsed.collegeId && parsed.collegeId !== "COMMON"
            ? parsed.collegeId
            : null
          : existing.collegeId
        : existing.collegeId;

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

    const nextStatus = parsed.status ?? existing.status;

    const updated = await db.$transaction(async (tx) => {
      const staff = await tx.staffProfile.update({
        where: { id },
        data: {
          collegeId: nextCollegeId,
          ...(isSuperAdmin && parsed.employeeCode ? { employeeCode: parsed.employeeCode.toUpperCase() } : {}),
          ...(parsed.salutation !== undefined ? { salutation: parsed.salutation || null } : {}),
          ...(parsed.fullName !== undefined ? { fullName: parsed.fullName } : {}),
          ...(parsed.gender !== undefined ? { gender: parsed.gender || null } : {}),
          ...(parsed.dob !== undefined
            ? { dob: parsed.dob ? new Date(`${parsed.dob}T00:00:00.000Z`) : null }
            : {}),
          ...(parsed.bloodGroup !== undefined ? { bloodGroup: parsed.bloodGroup || null } : {}),
          ...(parsed.facultyCategory !== undefined ? { facultyCategory: parsed.facultyCategory } : {}),
          ...(parsed.designation !== undefined ? { designation: parsed.designation } : {}),
          ...(parsed.department !== undefined ? { department: parsed.department } : {}),
          ...(parsed.qualification !== undefined ? { qualification: parsed.qualification } : {}),
          ...(parsed.specialization !== undefined ? { specialization: parsed.specialization || null } : {}),
          ...(parsed.experienceYears !== undefined ? { experienceYears: parsed.experienceYears } : {}),
          ...(parsed.joiningDate ? { joiningDate: new Date(`${parsed.joiningDate}T00:00:00.000Z`) } : {}),
          ...(parsed.employmentType !== undefined ? { employmentType: parsed.employmentType } : {}),
          ...(parsed.councilRegNo !== undefined ? { councilRegNo: parsed.councilRegNo || null } : {}),
          ...(parsed.phone !== undefined ? { phone: parsed.phone } : {}),
          ...(parsed.email !== undefined && parsed.email !== "" ? { email: parsed.email } : {}),
          ...(parsed.address !== undefined ? { address: parsed.address || null } : {}),
          ...(parsed.panNumber !== undefined ? { panNumber: parsed.panNumber || null } : {}),
          ...(parsed.bankName !== undefined ? { bankName: parsed.bankName || null } : {}),
          ...(parsed.bankAccountNo !== undefined ? { bankAccountNo: parsed.bankAccountNo || null } : {}),
          ...(parsed.bankIfsc !== undefined ? { bankIfsc: parsed.bankIfsc || null } : {}),
          ...(parsed.monthlySalary !== undefined ? { monthlySalary: parsed.monthlySalary } : {}),
          ...(parsed.bio !== undefined ? { bio: parsed.bio || null } : {}),
          ...(parsed.showOnWebsite !== undefined ? { showOnWebsite: parsed.showOnWebsite } : {}),
          ...(parsed.displayOrder !== undefined ? { displayOrder: parsed.displayOrder } : {}),
          status: nextStatus,
          isActive:
            nextStatus === FacultyStatus.ACTIVE ||
            nextStatus === FacultyStatus.ON_LEAVE,
          ...(nextAadhaarEncrypted
            ? { aadhaarEncrypted: nextAadhaarEncrypted, aadhaarLast4: nextAadhaarLast4 }
            : {}),
        },
        include: {
          college: { select: { id: true, name: true, code: true } },
        },
      });

      if (parsed.courseAssignments !== undefined) {
        await tx.facultyCourse.deleteMany({ where: { staffId: id } });
        const clean = parsed.courseAssignments.filter((a) => a.courseId || a.masterCourseId);
        if (clean.length > 0) {
          await tx.facultyCourse.createMany({
            data: clean.map((a) => ({
              staffId: id,
              courseId: a.courseId || null,
              masterCourseId: a.masterCourseId || null,
              subjectsTaught: a.subjectsTaught || null,
            })),
          });
        }
      }

      return staff;
    }, TX_OPTIONS);

    await writeAuditLog({
      ctx,
      collegeId: updated.collegeId,
      module: "FACULTY",
      action:
        parsed.showOnWebsite !== undefined && Object.keys(parsed).length === 1
          ? "TOGGLE_FACULTY_WEBSITE_VISIBILITY"
          : "UPDATE_FACULTY",
      entityType: "StaffProfile",
      entityId: id,
      oldValue: {
        fullName: existing.fullName,
        showOnWebsite: existing.showOnWebsite,
        status: existing.status,
      },
      newValue: {
        fullName: updated.fullName,
        showOnWebsite: updated.showOnWebsite,
        status: updated.status,
      },
      ipAddress: await getRequestIp(),
    });

    const { aadhaarEncrypted: _omit, ...safe } = updated;
    void _omit;

    return NextResponse.json({
      success: true,
      data: { ...safe, aadhaarMasked: maskAadhaar(updated.aadhaarLast4) },
      message: "Faculty profile updated.",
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
    const ctx = await requirePermission("users:write");
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin can delete faculty records." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    let mode: "permanent" | "deactivate" | "force_delete" = "permanent";
    let reason = "";
    try {
      const body = await req.json();
      if (body?.mode === "deactivate" || body?.mode === "force_delete") mode = body.mode;
      if (typeof body?.reason === "string") reason = body.reason.trim();
    } catch {
      // Allow empty body
    }

    const ipAddress = await getRequestIp();

    const result = await db.$transaction(async (tx) => {
      const existing = await tx.staffProfile.findUnique({
        where: { id },
        include: {
          _count: {
            select: {
              payslips: true,
              timetableSlots: true,
              staffAttendance: true,
              leaveRequests: true,
            },
          },
        },
      });
      if (!existing) {
        return { error: "Faculty record not found.", status: 404 as const };
      }

      const hasHistory =
        existing._count.payslips > 0 ||
        existing._count.timetableSlots > 0 ||
        existing._count.staffAttendance > 0;

      if (mode === "deactivate") {
        await tx.staffProfile.update({
          where: { id },
          data: { status: FacultyStatus.INACTIVE, isActive: false, showOnWebsite: false },
        });
        await tx.auditLog.create({
          data: {
            collegeId: existing.collegeId,
            actorUserId: ctx.userId,
            actorEmail: ctx.email,
            actorRole: ctx.role,
            module: "FACULTY",
            action: "DEACTIVATE_FACULTY",
            entityType: "StaffProfile",
            entityId: id,
            oldValue: { fullName: existing.fullName, employeeCode: existing.employeeCode },
            newValue: { status: "INACTIVE", reason: reason || null },
            ipAddress,
          },
        });
        return { action: "deactivated" as const, name: existing.fullName, code: existing.employeeCode };
      }

      if (hasHistory && mode !== "force_delete") {
        return {
          error: `This faculty member has linked payroll/timetable/attendance records. Choose Deactivate or Force Permanent Delete with a reason.`,
          requiresForce: true,
          status: 409 as const,
        };
      }
      if (mode === "force_delete" && reason.length < 3) {
        return {
          error: "Mandatory reason (min 3 characters) required for Force Delete.",
          status: 400 as const,
        };
      }

      await tx.auditLog.create({
        data: {
          collegeId: existing.collegeId,
          actorUserId: ctx.userId,
          actorEmail: ctx.email,
          actorRole: ctx.role,
          module: "FACULTY",
          action: mode === "force_delete" ? "FORCE_DELETE_FACULTY" : "DELETE_FACULTY",
          entityType: "StaffProfile",
          entityId: id,
          oldValue: {
            employeeCode: existing.employeeCode,
            fullName: existing.fullName,
            category: existing.facultyCategory,
            designation: existing.designation,
          } as Prisma.InputJsonValue,
          newValue: { deleted: true, reason: reason || null } as Prisma.InputJsonValue,
          ipAddress,
        },
      });

      await tx.staffProfile.delete({ where: { id } });
      return { action: "deleted" as const, name: existing.fullName, code: existing.employeeCode };
    }, TX_OPTIONS);

    if ("error" in result) {
      return NextResponse.json(
        { error: result.error, requiresForce: "requiresForce" in result ? result.requiresForce : false },
        { status: result.status }
      );
    }

    return NextResponse.json({
      success: true,
      message:
        result.action === "deactivated"
          ? `Deactivated ${result.name} (${result.code}) and removed from public website.`
          : `Deleted ${result.name} (${result.code}).`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
