import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { computeRetryBackoffMinutes, sendWhatsAppTemplateMessage } from "@/lib/whatsapp";
import { WhatsAppMessageStatus } from "@prisma/client";

const MAX_RETRIES = 3;

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("whatsapp:manage");
    const body = await req.json();
    const logId = String(body.logId ?? "");
    if (!logId) return NextResponse.json({ error: "logId required" }, { status: 400 });

    const existing = await db.whatsAppMessageLog.findUnique({ where: { id: logId } });
    if (!existing) return NextResponse.json({ error: "Log not found" }, { status: 404 });
    assertCollegeAccess(ctx, existing.collegeId);

    if (existing.retryCount >= MAX_RETRIES) {
      return NextResponse.json({ error: `Max retries (${MAX_RETRIES}) reached.` }, { status: 409 });
    }

    const setting = await db.whatsAppSetting.findUnique({ where: { collegeId: existing.collegeId } });
    const vars = Array.isArray((existing.payload as { variables?: string[] })?.variables)
      ? (existing.payload as { variables: string[] }).variables
      : [];

    const res = await sendWhatsAppTemplateMessage({
      phoneNumberId: setting?.phoneNumberId,
      accessTokenEncrypted: setting?.accessTokenEncrypted,
      testMode: setting?.testMode ?? true,
      toPhone: existing.recipientPhone,
      templateName: existing.templateName,
      languageCode: "en_US",
      variables: vars,
    });

    const nextRetryCount = existing.retryCount + 1;
    const updated = await db.whatsAppMessageLog.update({
      where: { id: existing.id },
      data: {
        retryCount: nextRetryCount,
        status: res.success ? WhatsAppMessageStatus.SENT : WhatsAppMessageStatus.FAILED,
        providerMessageId: res.providerMessageId ?? existing.providerMessageId,
        errorMessage: res.errorMessage ?? null,
        sentAt: res.success ? new Date() : null,
        nextRetryAt: res.success
          ? null
          : new Date(Date.now() + computeRetryBackoffMinutes(nextRetryCount) * 60 * 1000),
      },
    });

    return NextResponse.json({ data: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
