import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess, assertRecordOwnership, TenantAccessError } from "@/lib/tenant";
import { createSignedDownloadUrl } from "@/lib/storage";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("documents:read");
    const { id } = await context.params;

    const doc = await db.document.findUnique({
      where: { id },
      include: {
        application: { select: { email: true, agentId: true } },
        student: { select: { id: true, agentId: true } },
      },
    });
    if (!doc) return NextResponse.json({ error: "Document not found" }, { status: 404 });

    if (ctx.role === "STUDENT") {
      assertCollegeAccess(ctx, doc.collegeId);
      const isOwner =
        doc.application?.email === ctx.email ||
        (doc.studentId && doc.studentId === ctx.studentProfileId);
      if (!isOwner) {
        throw new TenantAccessError("Forbidden: you can only access your own documents", 403);
      }
    } else {
      assertRecordOwnership(ctx, {
        collegeId: doc.collegeId,
        agentId: doc.application?.agentId ?? doc.student?.agentId ?? null,
      });
    }

    const signed = await createSignedDownloadUrl({
      documentId: doc.id,
      driver: doc.storageDriver,
      storageKey: doc.storageKey,
      ttlSeconds: 300,
    });

    return NextResponse.json(signed);
  } catch (err) {
    return handleApiError(err);
  }
}
