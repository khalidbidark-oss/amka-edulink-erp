import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere } from "@/lib/tenant";
import {
  buildDocumentStorageKey,
  putPrivateObject,
  validateUploadedFile,
} from "@/lib/storage";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("lms:read");
    const baseWhere = buildCollegeWhere(ctx, req.nextUrl.searchParams.get("collegeId"));
    const data = await db.studyMaterial.findMany({
      where: baseWhere,
      orderBy: { createdAt: "desc" },
      include: {
        subject: { select: { id: true, code: true, name: true, course: { select: { code: true } } } },
        college: { select: { code: true } },
      },
    });
    return NextResponse.json({ data });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("lms:manage");
    const ct = req.headers.get("content-type") ?? "";

    let subjectId = "";
    let title = "";
    let description = "";
    let externalUrl = "";
    let storedInfo: { driver: string; storageKey: string; originalName: string; mimeType: string; sizeBytes: number } | null = null;

    if (ct.includes("multipart/form-data")) {
      const fd = await req.formData();
      subjectId = String(fd.get("subjectId") ?? "").trim();
      title = String(fd.get("title") ?? "").trim();
      description = String(fd.get("description") ?? "").trim();
      externalUrl = String(fd.get("externalUrl") ?? "").trim();
      const file = fd.get("file");

      const subjectCheck = await db.subject.findUnique({ where: { id: subjectId } });
      if (!subjectCheck || (ctx.role !== "SUPER_ADMIN" && subjectCheck.collegeId !== ctx.collegeId)) {
        return NextResponse.json({ error: "Invalid subject." }, { status: 400 });
      }

      if (file instanceof File && file.size > 0) {
        const buf = Buffer.from(await file.arrayBuffer());
        const check = validateUploadedFile(buf, file.type);
        if (!check.valid) return NextResponse.json({ error: check.error }, { status: 400 });
        const key = buildDocumentStorageKey(subjectCheck.collegeId, `lms/${subjectCheck.id}`, file.type);
        const saved = await putPrivateObject(key, buf, file.type);
        storedInfo = {
          driver: saved.driver,
          storageKey: saved.storageKey,
          originalName: file.name.slice(0, 140),
          mimeType: file.type,
          sizeBytes: buf.length,
        };
      }
    } else {
      const body = await req.json();
      subjectId = String(body.subjectId ?? "").trim();
      title = String(body.title ?? "").trim();
      description = String(body.description ?? "").trim();
      externalUrl = String(body.externalUrl ?? "").trim();
    }

    if (!subjectId || !title) {
      return NextResponse.json({ error: "subjectId and title are required." }, { status: 400 });
    }

    const subject = await db.subject.findUnique({ where: { id: subjectId } });
    if (!subject || (ctx.role !== "SUPER_ADMIN" && subject.collegeId !== ctx.collegeId)) {
      return NextResponse.json({ error: "Subject does not belong to your college." }, { status: 400 });
    }

    const created = await db.studyMaterial.create({
      data: {
        collegeId: subject.collegeId,
        subjectId: subject.id,
        title,
        description: description || null,
        externalUrl: externalUrl || null,
        storageDriver: storedInfo?.driver ?? "local",
        storageKey: storedInfo?.storageKey ?? null,
        originalName: storedInfo?.originalName ?? null,
        mimeType: storedInfo?.mimeType ?? null,
        sizeBytes: storedInfo?.sizeBytes ?? null,
        uploadedById: ctx.userId,
      },
    });
    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
