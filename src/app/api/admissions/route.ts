import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError, parsePagination } from "@/lib/api-response";
import { encryptSecret, maskAadhaar } from "@/lib/crypto";
import { buildAgentScopedWhere, resolveWriteCollegeId } from "@/lib/tenant";
import { applicationSchema, computeMeritScore } from "@/lib/validators/phase2";
import { ApplicationStatus } from "@prisma/client";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("admissions:read");
    const { searchParams } = req.nextUrl;
    const { page, limit, skip, search } = parsePagination(searchParams);
    const requestedCollegeId = searchParams.get("collegeId");
    const status = searchParams.get("status") as ApplicationStatus | null;
    const courseId = searchParams.get("courseId");
    const sortBy = searchParams.get("sort") === "merit" ? "merit" : "recent";

    const scopedBase = buildAgentScopedWhere(ctx, requestedCollegeId);
    const where = {
      ...scopedBase,
      ...(ctx.role === "STUDENT" ? { email: ctx.email } : {}),
      ...(status ? { status } : {}),
      ...(courseId ? { courseId } : {}),
      ...(search
        ? {
            OR: [
              { applicationNo: { contains: search, mode: "insensitive" as const } },
              { applicantName: { contains: search, mode: "insensitive" as const } },
              { email: { contains: search, mode: "insensitive" as const } },
              { phone: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      db.application.findMany({
        where,
        skip,
        take: limit,
        orderBy:
          sortBy === "merit"
            ? [{ meritScore: "desc" }, { createdAt: "asc" }]
            : { createdAt: "desc" },
        select: {
          id: true,
          collegeId: true,
          courseId: true,
          sessionId: true,
          agentId: true,
          applicationNo: true,
          currentStep: true,
          status: true,
          applicantName: true,
          email: true,
          phone: true,
          city: true,
          state: true,
          category: true,
          aadhaarLast4: true, // NEVER select aadhaarEncrypted in API output
          tenthPercent: true,
          twelfthPercent: true,
          entranceScore: true,
          meritScore: true,
          meritRank: true,
          consentAccepted: true,
          whatsappOptIn: true,
          rejectionReason: true,
          submittedAt: true,
          confirmedAt: true,
          createdAt: true,
          college: { select: { id: true, name: true, code: true } },
          course: { select: { id: true, name: true, code: true, totalSeats: true, filledSeats: true } },
          session: { select: { id: true, label: true } },
          agent: { select: { id: true, agentCode: true, agencyName: true } },
          student: { select: { id: true, enrollmentNo: true } },
          _count: { select: { documents: true } },
        },
      }),
      db.application.count({ where }),
    ]);

    const data = rows.map((r) => ({
      ...r,
      aadhaarMasked: maskAadhaar(r.aadhaarLast4),
    }));

    return NextResponse.json({
      data,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("admissions:write");
    const body = await req.json();
    const parsed = applicationSchema.parse(body);

    const collegeId = resolveWriteCollegeId(ctx, parsed.collegeId);

    // Cross-tenant FK verification
    const [college, course, session] = await Promise.all([
      db.college.findUnique({ where: { id: collegeId }, select: { id: true, code: true } }),
      db.course.findFirst({ where: { id: parsed.courseId, collegeId } }),
      db.academicSession.findFirst({
        where: { id: parsed.sessionId, OR: [{ collegeId }, { collegeId: null }] },
      }),
    ]);
    if (!college) return NextResponse.json({ error: "College not found" }, { status: 404 });
    if (!course) {
      return NextResponse.json({ error: "Course does not belong to this college." }, { status: 400 });
    }
    if (!session) {
      return NextResponse.json({ error: "Session does not belong to this college." }, { status: 400 });
    }

    const agentId = ctx.role === "AGENT" ? ctx.agentProfileId : parsed.agentId || null;
    const aadhaarEncrypted = parsed.aadhaar ? encryptSecret(parsed.aadhaar) : null;
    const aadhaarLast4 = parsed.aadhaar ? parsed.aadhaar.slice(-4) : null;
    const meritScore = computeMeritScore({
      tenthPercent: parsed.tenthPercent ?? null,
      twelfthPercent: parsed.twelfthPercent ?? null,
      entranceScore: parsed.entranceScore ?? null,
    });

    if (parsed.submit && !parsed.consentAccepted) {
      return NextResponse.json(
        { error: "Student data-use consent must be accepted before submitting." },
        { status: 400 }
      );
    }

    const created = await db.$transaction(async (tx) => {
      const count = await tx.application.count({ where: { collegeId } });
      const year = new Date().getFullYear();
      const applicationNo = `${college.code}-APP-${year}-${String(count + 1).padStart(4, "0")}`;

      return tx.application.create({
        data: {
          collegeId,
          courseId: course.id,
          sessionId: session.id,
          leadId: parsed.leadId || null,
          agentId,
          applicationNo,
          currentStep: parsed.submit ? 4 : parsed.currentStep ?? 1,
          status: parsed.submit ? ApplicationStatus.SUBMITTED : ApplicationStatus.DRAFT,
          applicantName: parsed.applicantName,
          email: ctx.role === "STUDENT" ? ctx.email : parsed.email,
          phone: parsed.phone,
          dob: parsed.dob ? new Date(parsed.dob) : null,
          gender: parsed.gender || null,
          guardianName: parsed.guardianName || null,
          address: parsed.address || null,
          city: parsed.city || null,
          state: parsed.state || null,
          pincode: parsed.pincode || null,
          category: parsed.category || null,
          aadhaarEncrypted,
          aadhaarLast4,
          tenthBoard: parsed.tenthBoard || null,
          tenthPercent: parsed.tenthPercent ?? null,
          twelfthBoard: parsed.twelfthBoard || null,
          twelfthPercent: parsed.twelfthPercent ?? null,
          entranceScore: parsed.entranceScore ?? null,
          meritScore,
          consentAccepted: Boolean(parsed.consentAccepted),
          consentPolicyVer: parsed.consentAccepted ? "v1.0" : null,
          consentAt: parsed.consentAccepted ? new Date() : null,
          whatsappOptIn: Boolean(parsed.whatsappOptIn),
          submittedAt: parsed.submit ? new Date() : null,
        },
        select: {
          id: true,
          collegeId: true,
          applicationNo: true,
          status: true,
          currentStep: true,
          applicantName: true,
          aadhaarLast4: true,
          meritScore: true,
        },
      });
    });

    await writeAuditLog({
      ctx,
      collegeId,
      module: "ADMISSIONS",
      action: parsed.submit ? "SUBMIT_APPLICATION" : "CREATE_APPLICATION",
      entityType: "Application",
      entityId: created.id,
      newValue: { applicationNo: created.applicationNo, status: created.status },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json(
      { data: { ...created, aadhaarMasked: maskAadhaar(created.aadhaarLast4) } },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
