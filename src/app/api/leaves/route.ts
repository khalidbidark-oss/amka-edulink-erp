import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere } from "@/lib/tenant";
import { ensureDefaultLeaveTypes } from "@/lib/finance-helpers";
import { putPrivateObject, validateUploadedFile } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("payroll:read");
    const where = buildCollegeWhere(ctx, req.nextUrl.searchParams.get("collegeId"));
    const canViewAll =
      ctx.role === "SUPER_ADMIN" ||
      ctx.role === "COLLEGE_ADMIN" ||
      ctx.role === "ACCOUNTANT";

    let leaveTypes = await db.leaveType.findMany({ where, orderBy: [{ isPaid: "desc" }, { name: "asc" }] });
    if (leaveTypes.length === 0) {
      const targetCollege =
        req.nextUrl.searchParams.get("collegeId") ||
        ctx.collegeId ||
        (await db.college.findFirst({ where: { isActive: true }, select: { id: true } }))?.id;
      if (targetCollege) {
        await ensureDefaultLeaveTypes(targetCollege);
        leaveTypes = await db.leaveType.findMany({ where, orderBy: [{ isPaid: "desc" }, { name: "asc" }] });
      }
    }

    const requests = await db.leaveRequest.findMany({
      where: {
        ...where,
        ...(!canViewAll ? { staff: { userId: ctx.userId } } : {}),
      },
      orderBy: { createdAt: "desc" },
      include: {
        staff: { select: { id: true, fullName: true, employeeCode: true, department: true, designation: true } },
        leaveType: { select: { id: true, code: true, name: true, isPaid: true } },
        college: { select: { name: true, code: true } },
      },
    });

    return NextResponse.json(
      { leaveTypes, requests },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("leaves:apply");
    const ct = req.headers.get("content-type") || "";
    let staffId = "";
    let leaveTypeId = "";
    let startDateStr = "";
    let endDateStr = "";
    let isHalfDay = false;
    let reason = "";
    let file: File | null = null;

    if (ct.includes("multipart/form-data")) {
      const fd = await req.formData();
      staffId = String(fd.get("staffId") ?? "").trim();
      leaveTypeId = String(fd.get("leaveTypeId") ?? "").trim();
      startDateStr = String(fd.get("startDate") ?? "").trim();
      endDateStr = String(fd.get("endDate") ?? startDateStr).trim();
      isHalfDay = String(fd.get("isHalfDay") ?? "false") === "true";
      reason = String(fd.get("reason") ?? "").trim();
      const maybeFile = fd.get("attachment");
      if (maybeFile instanceof File && maybeFile.size > 0) file = maybeFile;
    } else {
      const body = await req.json();
      staffId = String(body.staffId ?? "").trim();
      leaveTypeId = String(body.leaveTypeId ?? "").trim();
      startDateStr = String(body.startDate ?? "").trim();
      endDateStr = String(body.endDate ?? startDateStr).trim();
      isHalfDay = Boolean(body.isHalfDay);
      reason = String(body.reason ?? "").trim();
    }

    if (!leaveTypeId || !startDateStr || !reason) {
      return NextResponse.json({ error: "Leave type, start date, and reason are required." }, { status: 400 });
    }

    const staff = staffId
      ? await db.staffProfile.findUnique({ where: { id: staffId } })
      : await db.staffProfile.findFirst({ where: { userId: ctx.userId } });

    if (!staff) {
      return NextResponse.json({ error: "No linked staff profile found. Select a staff member." }, { status: 400 });
    }
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN" && ctx.collegeId && staff.collegeId && staff.collegeId !== ctx.collegeId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const resolvedColId =
      staff.collegeId ??
      ctx.collegeId ??
      (await db.college.findFirst({ where: { isActive: true }, select: { id: true } }))?.id;
    if (!resolvedColId) return NextResponse.json({ error: "No active college found." }, { status: 400 });

    const start = new Date(`${startDateStr.slice(0, 10)}T00:00:00.000Z`);
    const end = new Date(`${(isHalfDay ? startDateStr : endDateStr).slice(0, 10)}T00:00:00.000Z`);
    if (end < start) return NextResponse.json({ error: "End date must be on or after start date." }, { status: 400 });
    const totalDays = isHalfDay ? 1 : Math.floor((end.getTime() - start.getTime()) / (24 * 3600 * 1000)) + 1;

    let attachmentKey: string | null = null;
    let attachmentDriver: string | null = null;
    let attachmentMime: string | null = null;
    if (file) {
      const buffer = Buffer.from(await file.arrayBuffer());
      const valid = validateUploadedFile(buffer, file.type);
      if (!valid.valid) return NextResponse.json({ error: valid.error || "Invalid attachment." }, { status: 400 });
      const ext = file.type === "application/pdf" ? "pdf" : file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
      const stored = await putPrivateObject(`leave-docs/${staff.id}/${Date.now()}.${ext}`, buffer, file.type);
      attachmentKey = stored.storageKey;
      attachmentDriver = stored.driver;
      attachmentMime = file.type;
    }

    const created = await db.leaveRequest.create({
      data: {
        collegeId: resolvedColId,
        staffId: staff.id,
        leaveTypeId,
        startDate: start,
        endDate: end,
        totalDays,
        isHalfDay,
        reason,
        attachmentKey,
        attachmentDriver,
        attachmentMime,
      },
    });
    return NextResponse.json({ data: created, message: "Leave request submitted!" }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
