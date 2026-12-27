import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const attachSchema = z.object({
  holderType: z.enum(["STUDENT", "STAFF"]),
  holderId: z.string().min(1),
  storageDriver: z.string().min(1),
  storageKey: z.string().min(1),
});

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("idcards:manage");
    const parsed = attachSchema.parse(await req.json());

    if (parsed.holderType === "STUDENT") {
      const stu = await db.student.findUnique({ where: { id: parsed.holderId }, select: { id: true, collegeId: true } });
      if (!stu) return NextResponse.json({ error: "Student not found." }, { status: 404 });
      assertCollegeAccess(ctx, stu.collegeId);
      await db.student.update({
        where: { id: stu.id },
        data: { photoDriver: parsed.storageDriver, photoKey: parsed.storageKey },
      });
      await writeAuditLog({
        ctx,
        collegeId: stu.collegeId,
        module: "ID_CARDS",
        action: "ATTACH_ENHANCED_PHOTO",
        entityType: "Student",
        entityId: stu.id,
        newValue: { photoDriver: parsed.storageDriver },
        ipAddress: await getRequestIp(),
      });
      return NextResponse.json({ success: true, photoUrl: `/api/students/${stu.id}/photo?v=${Date.now()}` });
    }

    const fac = await db.staffProfile.findUnique({ where: { id: parsed.holderId }, select: { id: true, collegeId: true } });
    if (!fac) return NextResponse.json({ error: "Faculty not found." }, { status: 404 });
    if (fac.collegeId) assertCollegeAccess(ctx, fac.collegeId);
    await db.staffProfile.update({
      where: { id: fac.id },
      data: { photoDriver: parsed.storageDriver, photoKey: parsed.storageKey },
    });
    return NextResponse.json({ success: true, photoUrl: `/api/faculty/${fac.id}/photo?v=${Date.now()}` });
  } catch (err) {
    return handleApiError(err);
  }
}
