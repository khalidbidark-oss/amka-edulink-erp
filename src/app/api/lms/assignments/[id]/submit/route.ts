import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { buildDocumentStorageKey, putPrivateObject, validateUploadedFile } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("lms:submit");
    if (!ctx.studentProfileId) {
      return NextResponse.json({ error: "Only enrolled students can submit assignments." }, { status: 403 });
    }

    const { id } = await context.params;
    const assignment = await db.assignment.findUnique({ where: { id } });
    if (!assignment) return NextResponse.json({ error: "Assignment not found" }, { status: 404 });
    assertCollegeAccess(ctx, assignment.collegeId);

    const now = new Date();
    const isLate = now > assignment.dueAt;
    if (isLate && !assignment.allowLateSubmission) {
      return NextResponse.json({ error: "Due date passed. Late submissions are closed." }, { status: 409 });
    }

    const ct = req.headers.get("content-type") ?? "";
    let answerText = "";
    let fileInfo: { driver: string; key: string; name: string; mime: string } | null = null;

    if (ct.includes("multipart/form-data")) {
      const fd = await req.formData();
      answerText = String(fd.get("answerText") ?? "").trim();
      const file = fd.get("file");
      if (file instanceof File && file.size > 0) {
        const buf = Buffer.from(await file.arrayBuffer());
        const check = validateUploadedFile(buf, file.type);
        if (!check.valid) return NextResponse.json({ error: check.error }, { status: 400 });
        const key = buildDocumentStorageKey(assignment.collegeId, `lms-sub/${assignment.id}`, file.type);
        const saved = await putPrivateObject(key, buf, file.type);
        fileInfo = { driver: saved.driver, key: saved.storageKey, name: file.name.slice(0, 140), mime: file.type };
      }
    } else {
      const body = await req.json();
      answerText = String(body.answerText ?? "").trim();
    }

    if (!answerText && !fileInfo) {
      return NextResponse.json({ error: "Provide an answer or attach a PDF/image file." }, { status: 400 });
    }

    const sub = await db.assignmentSubmission.upsert({
      where: { assignmentId_studentId: { assignmentId: assignment.id, studentId: ctx.studentProfileId } },
      update: {
        answerText: answerText || null,
        submittedAt: now,
        isLate,
        status: "SUBMITTED",
        ...(fileInfo ? { storageDriver: fileInfo.driver, storageKey: fileInfo.key, originalName: fileInfo.name, mimeType: fileInfo.mime } : {}),
      },
      create: {
        collegeId: assignment.collegeId,
        assignmentId: assignment.id,
        studentId: ctx.studentProfileId,
        answerText: answerText || null,
        isLate,
        status: "SUBMITTED",
        storageDriver: fileInfo?.driver ?? "local",
        storageKey: fileInfo?.key ?? null,
        originalName: fileInfo?.name ?? null,
        mimeType: fileInfo?.mime ?? null,
      },
    });

    return NextResponse.json({ data: sub, message: isLate ? "Submitted (marked Late)." : "Assignment submitted!" }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
