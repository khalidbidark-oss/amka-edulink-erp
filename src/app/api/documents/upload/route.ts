import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess, assertRecordOwnership, TenantAccessError } from "@/lib/tenant";
import {
  buildDocumentStorageKey,
  putPrivateObject,
  validateUploadedFile,
} from "@/lib/storage";
import { documentTypeSchema } from "@/lib/validators/phase2";

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("documents:upload");
    const formData = await req.formData();

    const file = formData.get("file");
    const applicationId = String(formData.get("applicationId") ?? "").trim();
    const docTypeRaw = String(formData.get("docType") ?? "OTHER").trim();

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file uploaded." }, { status: 400 });
    }
    if (!applicationId) {
      return NextResponse.json({ error: "applicationId is required." }, { status: 400 });
    }

    const docType = documentTypeSchema.parse(docTypeRaw);

    const app = await db.application.findUnique({ where: { id: applicationId } });
    if (!app) {
      return NextResponse.json({ error: "Application not found." }, { status: 404 });
    }

    if (ctx.role === "STUDENT") {
      assertCollegeAccess(ctx, app.collegeId);
      if (app.email !== ctx.email) {
        throw new TenantAccessError("Forbidden: cannot upload to another student's application", 403);
      }
    } else {
      assertRecordOwnership(ctx, { collegeId: app.collegeId, agentId: app.agentId });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const validation = validateUploadedFile(buffer, file.type);
    if (!validation.valid) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const storageKey = buildDocumentStorageKey(
      app.collegeId,
      `applications/${app.id}`,
      file.type
    );
    const stored = await putPrivateObject(storageKey, buffer, file.type);

    const doc = await db.document.create({
      data: {
        collegeId: app.collegeId,
        applicationId: app.id,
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
        storageDriver: true,
        createdAt: true,
      },
    });

    await writeAuditLog({
      ctx,
      collegeId: app.collegeId,
      module: "DOCUMENTS",
      action: "UPLOAD_DOCUMENT",
      entityType: "Document",
      entityId: doc.id,
      newValue: { applicationId: app.id, docType, driver: stored.driver },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: doc }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
