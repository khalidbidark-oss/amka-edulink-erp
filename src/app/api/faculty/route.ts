import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { FacultyCategory, FacultyStatus, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { encryptSecret, maskAadhaar } from "@/lib/crypto";
import { generateNextEmployeeCode } from "@/lib/faculty-constants";

export const dynamic = "force-dynamic";

const TX_OPTIONS = { maxWait: 10000, timeout: 25000 };

const createFacultySchema = z.object({
  employeeCode: z.string().trim().max(32).optional().or(z.literal("")),
  salutation: z.string().trim().max(16).optional().nullable().or(z.literal("")),
  fullName: z.string().trim().min(2, "Full name is required").max(120),
  gender: z.string().trim().max(24).optional().nullable().or(z.literal("")),
  dob: z.string().trim().optional().nullable().or(z.literal("")),
  bloodGroup: z.string().trim().max(10).optional().nullable().or(z.literal("")),
  facultyCategory: z.nativeEnum(FacultyCategory).default(FacultyCategory.TEACHING),
  designation: z.string().trim().min(2, "Designation is required").max(100),
  department: z.string().trim().min(2, "Department is required").max(100),
  collegeId: z.string().trim().optional().nullable().or(z.literal("")),
  qualification: z.string().trim().min(1, "Qualification is required").max(140),
  specialization: z.string().trim().max(160).optional().nullable().or(z.literal("")),
  experienceYears: z.coerce.number().min(0).max(70).optional().nullable(),
  joiningDate: z.string().trim().optional().or(z.literal("")),
  employmentType: z.string().trim().max(40).optional().default("Full-Time"),
  councilRegNo: z.string().trim().max(80).optional().nullable().or(z.literal("")),
  phone: z.string().trim().min(8, "Valid phone number is required").max(20),
  email: z.string().trim().toLowerCase().email().optional().or(z.literal("")),
  address: z.string().trim().max(400).optional().nullable().or(z.literal("")),
  aadhaar: z.string().trim().optional().or(z.literal("")),
  panNumber: z.string().trim().toUpperCase().max(20).optional().nullable().or(z.literal("")),
  bankName: z.string().trim().max(100).optional().nullable().or(z.literal("")),
  bankAccountNo: z.string().trim().max(40).optional().nullable().or(z.literal("")),
  bankIfsc: z.string().trim().toUpperCase().max(20).optional().nullable().or(z.literal("")),
  monthlySalary: z.coerce.number().min(0).max(10000000).optional().nullable(),
  bio: z.string().trim().max(1000).optional().nullable().or(z.literal("")),
  showOnWebsite: z.boolean().optional().default(false),
  displayOrder: z.coerce.number().int().min(1).max(9999).optional().default(100),
  status: z.nativeEnum(FacultyStatus).optional().default(FacultyStatus.ACTIVE),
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

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("attendance:read");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    const sp = req.nextUrl.searchParams;
    const category = sp.get("category")?.trim() as FacultyCategory | null;
    const collegeId = sp.get("collegeId")?.trim() || null;
    const department = sp.get("department")?.trim() || null;
    const courseId = sp.get("courseId")?.trim() || null;
    const status = sp.get("status")?.trim() as FacultyStatus | null;
    const websiteOnly = sp.get("websiteOnly") === "true";
    const search = (sp.get("search") ?? "").trim();

    const scopeWhere: Prisma.StaffProfileWhereInput =
      !isSuperAdmin && ctx.collegeId
        ? { OR: [{ collegeId: ctx.collegeId }, { collegeId: null }] }
        : collegeId === "COMMON"
          ? { collegeId: null }
          : collegeId
            ? { OR: [{ collegeId }, { collegeId: null }] }
            : {};

    const where: Prisma.StaffProfileWhereInput = {
      ...scopeWhere,
      ...(category && category in FacultyCategory ? { facultyCategory: category } : {}),
      ...(department ? { department: { equals: department, mode: "insensitive" } } : {}),
      ...(status && status in FacultyStatus ? { status } : {}),
      ...(websiteOnly ? { showOnWebsite: true } : {}),
      ...(courseId
        ? {
            facultyCourses: {
              some: {
                OR: [{ courseId }, { masterCourseId: courseId }],
              },
            },
          }
        : {}),
      ...(search
        ? {
            OR: [
              { fullName: { contains: search, mode: "insensitive" } },
              { employeeCode: { contains: search, mode: "insensitive" } },
              { phone: { contains: search, mode: "insensitive" } },
              { email: { contains: search, mode: "insensitive" } },
              { qualification: { contains: search, mode: "insensitive" } },
              { specialization: { contains: search, mode: "insensitive" } },
              { designation: { contains: search, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const kpiBase: Prisma.StaffProfileWhereInput =
      !isSuperAdmin && ctx.collegeId
        ? { OR: [{ collegeId: ctx.collegeId }, { collegeId: null }] }
        : {};

    const [rows, total, teaching, visiting, nonTeaching, published] = await Promise.all([
      db.staffProfile.findMany({
        where,
        orderBy: [{ displayOrder: "asc" }, { fullName: "asc" }],
        include: {
          college: { select: { id: true, name: true, code: true } },
          user: { select: { id: true, email: true, role: true, isActive: true } },
          facultyCourses: {
            include: {
              course: { select: { id: true, name: true, code: true } },
              masterCourse: { select: { id: true, name: true, code: true } },
            },
          },
          _count: {
            select: {
              facultyDocuments: true,
              idCards: true,
              timetableSlots: true,
              payslips: true,
            },
          },
        },
      }),
      db.staffProfile.count({ where: kpiBase }),
      db.staffProfile.count({ where: { ...kpiBase, facultyCategory: FacultyCategory.TEACHING } }),
      db.staffProfile.count({ where: { ...kpiBase, facultyCategory: FacultyCategory.EXTERNAL_VISITING } }),
      db.staffProfile.count({ where: { ...kpiBase, facultyCategory: FacultyCategory.NON_TEACHING } }),
      db.staffProfile.count({ where: { ...kpiBase, showOnWebsite: true, status: FacultyStatus.ACTIVE } }),
    ]);

    const data = rows.map((r) => {
      const {
        aadhaarEncrypted: _a,
        bankAccountNo: _b,
        panNumber: _p,
        monthlySalary: _m,
        ...safe
      } = r;
      void _a;
      void _b;
      void _p;
      void _m;
      return {
        ...safe,
        experienceYears: r.experienceYears !== null ? Number(r.experienceYears) : null,
        monthlySalary: isSuperAdmin || ctx.role === "ACCOUNTANT" || ctx.role === "COLLEGE_ADMIN"
          ? r.monthlySalary !== null ? Number(r.monthlySalary) : null
          : null,
        aadhaarMasked: maskAadhaar(r.aadhaarLast4),
        photoUrl: r.photoKey ? `/api/faculty/${r.id}/photo?v=${r.updatedAt.getTime()}` : null,
        hasLogin: Boolean(r.userId),
      };
    });

    return NextResponse.json(
      {
        data,
        summary: {
          total,
          teaching,
          visiting,
          nonTeaching,
          published,
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("users:write");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    if (!isSuperAdmin && ctx.role !== "COLLEGE_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin or College Admin can add faculty." },
        { status: 403 }
      );
    }

    const parsed = createFacultySchema.parse(await req.json());
    const collegeId = isSuperAdmin
      ? parsed.collegeId && parsed.collegeId !== "COMMON"
        ? parsed.collegeId
        : null
      : ctx.collegeId;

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

    const ipAddress = await getRequestIp();

    const created = await db.$transaction(async (tx) => {
      const employeeCode =
        isSuperAdmin && parsed.employeeCode?.trim()
          ? parsed.employeeCode.trim().toUpperCase()
          : await generateNextEmployeeCode(tx);

      const safeEmail =
        parsed.email && parsed.email.trim().length > 0
          ? parsed.email.trim()
          : `${employeeCode.toLowerCase().replace(/[^a-z0-9]/g, "")}@faculty.amkaedulink.local`;

      const joiningDate = parsed.joiningDate
        ? new Date(`${parsed.joiningDate}T00:00:00.000Z`)
        : new Date();

      const staff = await tx.staffProfile.create({
        data: {
          collegeId,
          employeeCode,
          salutation: parsed.salutation || null,
          fullName: parsed.fullName,
          gender: parsed.gender || null,
          dob: parsed.dob ? new Date(`${parsed.dob}T00:00:00.000Z`) : null,
          bloodGroup: parsed.bloodGroup || null,
          facultyCategory: parsed.facultyCategory,
          designation: parsed.designation,
          department: parsed.department,
          qualification: parsed.qualification,
          specialization: parsed.specialization || null,
          experienceYears: parsed.experienceYears ?? null,
          joiningDate,
          employmentType: parsed.employmentType || "Full-Time",
          councilRegNo: parsed.councilRegNo || null,
          phone: parsed.phone,
          email: safeEmail,
          address: parsed.address || null,
          aadhaarEncrypted,
          aadhaarLast4,
          panNumber: parsed.panNumber || null,
          bankName: parsed.bankName || null,
          bankAccountNo: parsed.bankAccountNo || null,
          bankIfsc: parsed.bankIfsc || null,
          monthlySalary: parsed.monthlySalary ?? null,
          bio: parsed.bio || null,
          showOnWebsite: parsed.showOnWebsite ?? false,
          displayOrder: parsed.displayOrder ?? 100,
          status: parsed.status ?? FacultyStatus.ACTIVE,
          isActive:
            parsed.status === FacultyStatus.ACTIVE ||
            parsed.status === FacultyStatus.ON_LEAVE,
        },
        include: {
          college: { select: { id: true, name: true, code: true } },
        },
      });

      if (parsed.courseAssignments && parsed.courseAssignments.length > 0) {
        const cleanAssignments = parsed.courseAssignments.filter(
          (a) => a.courseId || a.masterCourseId
        );
        if (cleanAssignments.length > 0) {
          await tx.facultyCourse.createMany({
            data: cleanAssignments.map((a) => ({
              staffId: staff.id,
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
      collegeId: created.collegeId,
      module: "FACULTY",
      action: "CREATE_FACULTY",
      entityType: "StaffProfile",
      entityId: created.id,
      newValue: {
        employeeCode: created.employeeCode,
        fullName: created.fullName,
        category: created.facultyCategory,
        designation: created.designation,
        showOnWebsite: created.showOnWebsite,
      },
      ipAddress,
    });

    const { aadhaarEncrypted: _omit, ...safe } = created;
    void _omit;

    return NextResponse.json(
      {
        success: true,
        data: { ...safe, aadhaarMasked: maskAadhaar(created.aadhaarLast4) },
        message: `Added ${created.salutation ? `${created.salutation} ` : ""}${created.fullName} (${created.employeeCode}).`,
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
