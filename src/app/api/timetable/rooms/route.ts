import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere, resolveWriteCollegeId } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const roomSchema = z.object({
  collegeId: z.string().trim().min(1, "College is required").optional(),
  roomCode: z.string().trim().toUpperCase().min(1, "Room code required").max(24),
  roomName: z.string().trim().min(2, "Room name required").max(120),
  roomType: z.enum(["CLASSROOM", "LAB", "SEMINAR_HALL", "CLINICAL_WARD", "LIBRARY"]).default("CLASSROOM"),
  capacity: z.coerce.number().int().min(1).max(2000).default(60),
  isActive: z.boolean().optional().default(true),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("timetable:read");
    const where = buildCollegeWhere(ctx, req.nextUrl.searchParams.get("collegeId"));
    const data = await db.collegeRoom.findMany({
      where,
      orderBy: [{ roomType: "asc" }, { roomCode: "asc" }],
      include: { college: { select: { id: true, name: true, code: true } } },
    });
    return NextResponse.json({ data }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("timetable:write");
    const parsed = roomSchema.parse(await req.json());
    const collegeId = resolveWriteCollegeId(ctx, parsed.collegeId);

    const created = await db.collegeRoom.create({
      data: {
        collegeId,
        roomCode: parsed.roomCode,
        roomName: parsed.roomName,
        roomType: parsed.roomType,
        capacity: parsed.capacity,
        isActive: parsed.isActive ?? true,
      },
      include: { college: { select: { id: true, name: true, code: true } } },
    });

    await writeAuditLog({
      ctx,
      collegeId,
      module: "TIMETABLE",
      action: "CREATE_ROOM",
      entityType: "CollegeRoom",
      entityId: created.id,
      newValue: created,
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
