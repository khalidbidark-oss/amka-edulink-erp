import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import {
  deletePrivateObject,
  putPrivateObject,
  readLocalPrivateObject,
  readPrivateBlobObject,
  validateUploadedFile,
} from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requirePermission("attendance:read");
    const { id } = await context.params;
    const docId = req.nextUrl.searchParams.get("docId")?.trim();
    if (!docId) {
      const docs = await db.facultyDocument.findMany({
        where: { staffId: id },
        orderBy: { createdAt: "desc" },
      });
      return NextResponse.json({ data: docs }, { headers: { "Cache-Control": "no-store" } });
    }

    const doc = await db.facultyDocument.findFirst({ where: { id: docId, staffId: id } });
    if (!doc) return NextResponse.json({ error: "Document not found." }, { status: 404 });

    if (doc.storageDriver === "blob") {
      const result = await readPrivateBlobObject(doc.storageKey);
      if (!result || result.statusCode !== 200) {
        return new NextResponse("Not found", { status: 404 });
      }
      return new NextResponse(result.stream, {
        headers: {
          "Content-Type": doc.mimeType,
          "Content-Disposition": `inline; filename="${doc.originalName.replace(/"/g, "")}"`,
          "Cache-Control": "private, max-age=120",
        },
      });
    }

    const buf = await readLocalPrivateObject(doc.storageKey);
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": doc.mimeType,
        "Content-Disposition": `inline; filename="${doc.originalName.replace(/"/g, "")}"`,
        "Cache-Control": "private, max-age=120",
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
    const ctx = await requirePermission("users:write");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    if (!isSuperAdmin && ctx.role !== "COLLEGE_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await context.params;
    const staff = await db.staffProfile.findUnique({ where: { id }, select: { id: true } });
    if (!staff) return NextResponse.json({ error: "Faculty not found." }, { status: 404 });

    const formData = await req.formData();
    const file = formData.get("file");
    const docType = String(formData.get("docType") || "OTHER");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Please attach a file." }, { status: 400 });
    }

    const buf = Buffer.from(await file.arrayBuffer());
    const valid = validateUploadedFile(buf, file.type);
    if (!valid.valid) {
      return NextResponse.json({ error: valid.error }, { status: 400 });
    }

    const safeExt =
      file.type === "application/pdf"
        ? "pdf"
        : file.type === "image/png"
          ? "png"
          : file.type === "image/webp"
            ? "webp"
            : "jpg";
    const storageKey = `faculty-docs/${id}/${Date.now()}.${safeExt}`;
    const stored = await putPrivateObject(storageKey, buf, file.type);

    const created = await db.facultyDocument.create({
      data: {
        staffId: id,
        docType,
        originalName: file.name,
        storageDriver: stored.driver,
        storageKey: stored.storageKey,
        mimeType: file.type,
        sizeBytes: buf.length,
      },
    });

    return NextResponse.json({ success: true, data: created, message: "Document uploaded." }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("users:write");
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden: only Super Admin can delete documents." }, { status: 403 });
    }
    const { id } = await context.params;
    const docId = req.nextUrl.searchParams.get("docId")?.trim();
    if (!docId) return NextResponse.json({ error: "docId required." }, { status: 400 });

    const doc = await db.facultyDocument.findFirst({ where: { id: docId, staffId: id } });
    if (!doc) return NextResponse.json({ error: "Document not found." }, { status: 404 });

    await deletePrivateObject(doc.storageDriver, doc.storageKey).catch(() => undefined);
    await db.facultyDocument.delete({ where: { id: doc.id } });

    return NextResponse.json({ success: true, message: "Document removed." });
  } catch (err) {
    return handleApiError(err);
  }
}
