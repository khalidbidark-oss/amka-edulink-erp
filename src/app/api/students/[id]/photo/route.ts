import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess, assertRecordOwnership, TenantAccessError } from "@/lib/tenant";
import {
  deletePrivateObject,
  putPrivateObject,
  readLocalPrivateObject,
  readPrivateBlobObject,
  validateUploadedImage,
} from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("students:read");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    const { id } = await context.params;
    const student = await db.student.findUnique({
      where: { id },
      select: { id: true, collegeId: true, agentId: true, photoKey: true, photoDriver: true },
    });
    if (!student || !student.photoKey) {
      return NextResponse.json({ error: "Photo not found." }, { status: 404 });
    }
    if (ctx.role === "STUDENT") {
      if (student.id !== ctx.studentProfileId) throw new TenantAccessError("Forbidden", 403);
    } else if (!isSuperAdmin) {
      assertRecordOwnership(ctx, { collegeId: student.collegeId, agentId: student.agentId });
    }

    const driver = student.photoDriver || "blob";
    if (driver === "blob") {
      const result = await readPrivateBlobObject(student.photoKey);
      if (!result || result.statusCode !== 200) {
        return NextResponse.json({ error: "Photo not found." }, { status: 404 });
      }
      return new NextResponse(result.stream, {
        headers: {
          "Content-Type": result.blob.contentType || "image/jpeg",
          "Cache-Control": "private, max-age=300",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    const buf = await readLocalPrivateObject(student.photoKey);
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "private, max-age=300",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("admissions:write");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    const { id } = await context.params;

    const student = await db.student.findUnique({ where: { id } });
    if (!student) {
      return NextResponse.json({ error: "Student not found." }, { status: 404 });
    }
    if (!isSuperAdmin) {
      assertCollegeAccess(ctx, student.collegeId);
    }

    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Please select a JPG, PNG, or WEBP photo." }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const validation = validateUploadedImage(buffer, file.type);
    if (!validation.valid) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const key = `students/${student.id}/photo-${Date.now()}-${crypto.randomBytes(4).toString("hex")}.${ext}`;
    const stored = await putPrivateObject(key, buffer, file.type);

    const prevKey = student.photoKey;
    const prevDriver = student.photoDriver || "blob";

    await db.student.update({
      where: { id },
      data: { photoKey: stored.storageKey, photoDriver: stored.driver },
    });

    if (prevKey) {
      await deletePrivateObject(prevDriver, prevKey);
    }

    await writeAuditLog({
      ctx,
      collegeId: student.collegeId,
      module: "STUDENTS",
      action: "UPLOAD_STUDENT_PHOTO",
      entityType: "Student",
      entityId: id,
      newValue: { photoKey: stored.storageKey },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      success: true,
      photoUrl: `/api/students/${id}/photo?v=${Date.now()}`,
      message: "Passport photo uploaded successfully.",
    });
  } catch (err) {
    return handleApiError(err);
  }
}
