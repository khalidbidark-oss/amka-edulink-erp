import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import {
  buildDocumentStorageKey,
  putPrivateObject,
  validateUploadedFile,
} from "@/lib/storage";
import { documentTypeSchema } from "@/lib/validators/phase2";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("documents:upload");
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
    const docTypeRaw = String(formData.get("docType") ?? "OTHER").trim();
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file uploaded." }, { status: 400 });
    }

    const docType = documentTypeSchema.parse(docTypeRaw);
    const buffer = Buffer.from(await file.arrayBuffer());
    const validation = validateUploadedFile(buffer, file.type);
    if (!validation.valid) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const storageKey = buildDocumentStorageKey(
      student.collegeId,
      `students/${student.id}`,
      file.type
    );
    const stored = await putPrivateObject(storageKey, buffer, file.type);

    const doc = await db.document.create({
      data: {
        collegeId: student.collegeId,
        studentId: student.id,
        applicationId: student.applicationId,
        docType,
        originalName: file.name.slice(0, 140),
        storageDriver: stored.driver,
        storageKey: stored.storageKey,
        mimeType: file.type,
        sizeBytes: buffer.length,
      },
      select: {
        id: true,
        docType: true,
        originalName: true,
        mimeType: true,
        sizeBytes: true,
        verificationStatus: true,
        createdAt: true,
      },
    });

    await writeAuditLog({
      ctx,
      collegeId: student.collegeId,
      module: "DOCUMENTS",
      action: "UPLOAD_STUDENT_DOCUMENT",
      entityType: "Document",
      entityId: doc.id,
      newValue: { studentId: student.id, docType },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: doc }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
