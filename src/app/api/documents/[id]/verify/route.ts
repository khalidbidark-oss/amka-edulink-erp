import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { documentVerifySchema } from "@/lib/validators/phase2";
import { VerificationStatus } from "@prisma/client";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("documents:verify");
    const { id } = await context.params;
    const existing = await db.document.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Document not found" }, { status: 404 });
    assertCollegeAccess(ctx, existing.collegeId);

    const body = await req.json();
    const parsed = documentVerifySchema.parse(body);

    if (
      parsed.verificationStatus === VerificationStatus.REJECTED &&
      !parsed.rejectionReason
    ) {
      return NextResponse.json(
        { error: "Rejection reason is required when rejecting a document." },
        { status: 400 }
      );
    }

    const updated = await db.document.update({
      where: { id },
      data: {
        verificationStatus: parsed.verificationStatus,
        rejectionReason:
          parsed.verificationStatus === VerificationStatus.REJECTED
            ? parsed.rejectionReason || null
            : null,
        verifiedById: ctx.userId,
        verifiedAt: new Date(),
      },
      select: {
        id: true,
        docType: true,
        verificationStatus: true,
        rejectionReason: true,
        verifiedAt: true,
      },
    });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "DOCUMENTS",
      action: `DOCUMENT_${parsed.verificationStatus}`,
      entityType: "Document",
      entityId: id,
      oldValue: { verificationStatus: existing.verificationStatus },
      newValue: updated,
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
