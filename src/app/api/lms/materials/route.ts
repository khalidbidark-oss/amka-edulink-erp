import { NextRequest, NextResponse } from "next/server";
import { LmsMaterialType } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { buildDocumentStorageKey, putPrivateObject, validateUploadedFile } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("lms:manage");
    const fd = await req.formData();
    const subjectId = String(fd.get("subjectId") ?? "").trim();
    const title = String(fd.get("title") ?? "").trim();
    const description = String(fd.get("description") ?? "").trim();
    const externalUrl = String(fd.get("externalUrl") ?? "").trim();
    const rawType = String(fd.get("materialType") ?? "PDF_NOTES").trim();
    const materialType = (["PDF_NOTES", "PPT_SLIDES", "VIDEO_LINK", "QUESTION_BANK", "CLINICAL_MANUAL"].includes(rawType)
      ? rawType
      : "PDF_NOTES") as LmsMaterialType;
    const isPublished = String(fd.get("isPublished") ?? "true") !== "false";
    const file = fd.get("file");

    if (!subjectId || !title) {
      return NextResponse.json({ error: "Subject and title are required." }, { status: 400 });
    }
    const subject = await db.subject.findUnique({ where: { id: subjectId } });
    if (!subject) return NextResponse.json({ error: "Subject not found." }, { status: 404 });
    assertCollegeAccess(ctx, subject.collegeId);

    let storedInfo: { driver: string; storageKey: string; originalName: string; mimeType: string; sizeBytes: number } | null = null;
    if (file instanceof File && file.size > 0) {
      const buf = Buffer.from(await file.arrayBuffer());
      const check = validateUploadedFile(buf, file.type);
      if (!check.valid) return NextResponse.json({ error: check.error }, { status: 400 });
      const key = buildDocumentStorageKey(subject.collegeId, `lms/${subject.id}`, file.type);
      const saved = await putPrivateObject(key, buf, file.type);
      storedInfo = {
        driver: saved.driver,
        storageKey: saved.storageKey,
        originalName: file.name.slice(0, 140),
        mimeType: file.type,
        sizeBytes: buf.length,
      };
    }

    const created = await db.studyMaterial.create({
      data: {
        collegeId: subject.collegeId,
        courseId: subject.courseId,
        academicYear: subject.academicYear,
        subjectId: subject.id,
        title,
        description: description || null,
        materialType,
        externalUrl: externalUrl || null,
        storageDriver: storedInfo?.driver ?? "local",
        storageKey: storedInfo?.storageKey ?? null,
        originalName: storedInfo?.originalName ?? null,
        mimeType: storedInfo?.mimeType ?? null,
        sizeBytes: storedInfo?.sizeBytes ?? null,
        isPublished,
        uploadedById: ctx.userId,
      },
    });

    await writeAuditLog({
      ctx,
      collegeId: subject.collegeId,
      module: "LMS",
      action: "CREATE_MATERIAL",
      entityType: "StudyMaterial",
      entityId: created.id,
      newValue: { title, materialType },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: created, message: "Study material published!" }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function GET() {
  try {
    const ctx = await requirePermission("lms:read");
    const data = await db.studyMaterial.findMany({
      where: ctx.role === "SUPER_ADMIN" ? {} : { collegeId: ctx.collegeId ?? "__none__" },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json({ data }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err);
  }
}
