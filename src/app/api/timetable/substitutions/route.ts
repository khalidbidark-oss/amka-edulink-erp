import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess, buildCollegeWhere } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const subSchema = z.object({
  slotId: z.string().min(1, "Timetable slot is required"),
  substitutionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD date format"),
  substituteFacultyId: z.string().min(1, "Substitute faculty is required"),
  reason: z.string().trim().max(300).optional().or(z.literal("")),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("timetable:read");
    const collegeWhere = buildCollegeWhere(ctx, req.nextUrl.searchParams.get("collegeId"));
    const dateStr = req.nextUrl.searchParams.get("date");

    const data = await db.timetableSubstitution.findMany({
      where: {
        slot: { ...collegeWhere },
        ...(dateStr ? { substitutionDate: new Date(`${dateStr}T00:00:00.000Z`) } : {}),
      },
      orderBy: { substitutionDate: "desc" },
      take: 100,
      include: {
        slot: {
          include: {
            course: { select: { name: true, code: true } },
            subject: { select: { name: true, code: true } },
            room: { select: { roomCode: true, roomName: true } },
          },
        },
        originalFaculty: { select: { id: true, fullName: true, designation: true } },
        substituteFaculty: { select: { id: true, fullName: true, designation: true } },
      },
    });
    return NextResponse.json({ data }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("timetable:write");
    const parsed = subSchema.parse(await req.json());

    const slot = await db.timetableSlot.findUnique({ where: { id: parsed.slotId } });
    if (!slot) return NextResponse.json({ error: "Timetable slot not found." }, { status: 404 });
    assertCollegeAccess(ctx, slot.collegeId);

    const subDate = new Date(`${parsed.substitutionDate}T00:00:00.000Z`);
    const created = await db.timetableSubstitution.upsert({
      where: { slotId_substitutionDate: { slotId: slot.id, substitutionDate: subDate } },
      create: {
        slotId: slot.id,
        substitutionDate: subDate,
        originalFacultyId: slot.teacherId,
        substituteFacultyId: parsed.substituteFacultyId,
        reason: parsed.reason || null,
        assignedById: ctx.userId,
      },
      update: {
        substituteFacultyId: parsed.substituteFacultyId,
        reason: parsed.reason || null,
        assignedById: ctx.userId,
      },
      include: {
        originalFaculty: { select: { fullName: true } },
        substituteFaculty: { select: { fullName: true } },
      },
    });

    await writeAuditLog({
      ctx,
      collegeId: slot.collegeId,
      module: "TIMETABLE",
      action: "ASSIGN_SUBSTITUTE",
      entityType: "TimetableSubstitution",
      entityId: created.id,
      newValue: {
        slotId: slot.id,
        substitutionDate: parsed.substitutionDate,
        substituteFacultyId: parsed.substituteFacultyId,
        reason: parsed.reason,
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: created, message: "Substitute faculty assigned!" }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const ctx = await requirePermission("timetable:write");
    const id = req.nextUrl.searchParams.get("id")?.trim();
    if (!id) return NextResponse.json({ error: "Missing substitution id." }, { status: 400 });
    const existing = await db.timetableSubstitution.findUnique({
      where: { id },
      include: { slot: { select: { collegeId: true } } },
    });
    if (!existing) return NextResponse.json({ error: "Substitution not found." }, { status: 404 });
    assertCollegeAccess(ctx, existing.slot.collegeId);
    await db.timetableSubstitution.delete({ where: { id } });

    await writeAuditLog({
      ctx,
      collegeId: existing.slot.collegeId,
      module: "TIMETABLE",
      action: "DELETE_SUBSTITUTE",
      entityType: "TimetableSubstitution",
      entityId: id,
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return handleApiError(err);
  }
}
