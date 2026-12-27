import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess, getAccessibleCollegeIds } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const createGatePassSchema = z.object({
  allocationId: z.string().min(1, "Select an active hostel boarder"),
  passType: z.enum(["LOCAL_OUTING", "HOME_LEAVE", "CLINICAL_DUTY", "MEDICAL"]).default("LOCAL_OUTING"),
  outDatetime: z.string().min(1, "Out date/time required"),
  expectedReturnDatetime: z.string().min(1, "Expected return date/time required"),
  destination: z.string().trim().min(2, "Destination required").max(160),
  reason: z.string().trim().min(3, "Reason required").max(320),
  parentConsentVerified: z.boolean().default(false),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("hostel:read");
    const allowed = getAccessibleCollegeIds(ctx);
    const collegeId = req.nextUrl.searchParams.get("collegeId")?.trim() || null;
    const statusFilter = req.nextUrl.searchParams.get("status")?.trim() || null;

    const where: Record<string, unknown> = {};
    if (ctx.role === "STUDENT") {
      where.studentId = ctx.studentProfileId ?? "__none__";
    } else if (allowed === null) {
      if (collegeId) where.collegeId = collegeId;
    } else {
      where.collegeId = collegeId && allowed.includes(collegeId) ? collegeId : { in: allowed };
    }
    if (statusFilter && statusFilter !== "ALL") {
      where.status = statusFilter;
    }

    const list = await db.hostelGatePass.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 200,
      include: {
        student: {
          select: {
            id: true,
            fullName: true,
            enrollmentNo: true,
            phone: true,
            guardianName: true,
            college: { select: { name: true, code: true } },
            course: { select: { name: true, code: true } },
          },
        },
        allocation: {
          select: {
            id: true,
            bedNo: true,
            guardianPhone: true,
            room: { select: { roomNo: true, hostel: { select: { name: true, wardenPhone: true } } } },
          },
        },
      },
    });

    const now = new Date();
    const enriched = list.map((gp) => ({
      ...gp,
      effectiveStatus:
        gp.status === "OUT" && gp.expectedReturnDatetime < now ? "OVERDUE" : gp.status,
    }));

    return NextResponse.json({ data: enriched }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("hostel:manage");
    const parsed = createGatePassSchema.parse(await req.json());

    const alloc = await db.hostelAllocation.findUnique({
      where: { id: parsed.allocationId },
      include: { student: { select: { id: true, fullName: true, collegeId: true } } },
    });
    if (!alloc || !alloc.isActive) {
      return NextResponse.json({ error: "Active hostel allocation not found." }, { status: 404 });
    }
    assertCollegeAccess(ctx, alloc.collegeId);

    const outDt = new Date(parsed.outDatetime);
    const retDt = new Date(parsed.expectedReturnDatetime);
    if (Number.isNaN(outDt.getTime()) || Number.isNaN(retDt.getTime()) || retDt <= outDt) {
      return NextResponse.json(
        { error: "Expected return time must be after Out time." },
        { status: 400 }
      );
    }

    const year = new Date().getFullYear();
    const regex = new RegExp(`^GP-${year}-(\\d+)$`);
    const existingNos = await db.hostelGatePass.findMany({
      where: { passNo: { startsWith: `GP-${year}-` } },
      select: { passNo: true },
    });
    let maxSeq = 0;
    for (const r of existingNos) {
      const m = r.passNo.match(regex);
      if (m) {
        const n = parseInt(m[1], 10);
        if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
      }
    }
    const passNo = `GP-${year}-${String(maxSeq + 1).padStart(4, "0")}`;

    const created = await db.hostelGatePass.create({
      data: {
        collegeId: alloc.collegeId,
        allocationId: alloc.id,
        studentId: alloc.studentId,
        passNo,
        passType: parsed.passType,
        outDatetime: outDt,
        expectedReturnDatetime: retDt,
        destination: parsed.destination,
        reason: parsed.reason,
        parentConsentVerified: parsed.parentConsentVerified,
        status: parsed.parentConsentVerified ? "APPROVED" : "PENDING",
        approvedById: parsed.parentConsentVerified ? ctx.userId : null,
      },
    });

    await writeAuditLog({
      ctx,
      collegeId: alloc.collegeId,
      module: "HOSTEL",
      action: "CREATE_GATE_PASS",
      entityType: "HostelGatePass",
      entityId: created.id,
      newValue: { passNo, student: alloc.student.fullName, destination: parsed.destination, status: created.status },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: created, message: `Gate Pass ${passNo} issued!` }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
