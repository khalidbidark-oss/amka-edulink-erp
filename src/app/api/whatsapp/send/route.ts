import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { resolveWriteCollegeId } from "@/lib/tenant";
import { whatsappSendSchema } from "@/lib/validators/phase7";
import { computeRetryBackoffMinutes, sendWhatsAppTemplateMessage } from "@/lib/whatsapp";
import { WhatsAppMessageStatus } from "@prisma/client";

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("whatsapp:manage");
    const body = await req.json();
    const parsed = whatsappSendSchema.parse(body);
    const collegeId = resolveWriteCollegeId(ctx, parsed.collegeId);

    // Enforce opt-in check when sending to a student record
    if (parsed.studentId) {
      const stu = await db.student.findFirst({
        where: { id: parsed.studentId, collegeId },
        select: { id: true, whatsappOptIn: true },
      });
      if (stu && !stu.whatsappOptIn) {
        const log = await db.whatsAppMessageLog.create({
          data: {
            collegeId,
            studentId: stu.id,
            recipientPhone: parsed.recipientPhone,
            eventType: parsed.eventType,
            templateName: "opt_in_blocked",
            payload: { variables: parsed.variables },
            status: WhatsAppMessageStatus.OPTED_OUT,
            errorMessage: "Blocked: student has not opted in to WhatsApp notifications.",
          },
        });
        return NextResponse.json(
          { error: "Student has opted out of WhatsApp notifications.", log },
          { status: 403 }
        );
      }
    }

    const [setting, template] = await Promise.all([
      db.whatsAppSetting.findUnique({ where: { collegeId } }),
      db.whatsAppTemplate.findUnique({
        where: { collegeId_eventType: { collegeId, eventType: parsed.eventType } },
      }),
    ]);

    const templateName = template?.metaTemplateName ?? parsed.eventType.toLowerCase();
    const sendRes = await sendWhatsAppTemplateMessage({
      phoneNumberId: setting?.phoneNumberId,
      accessTokenEncrypted: setting?.accessTokenEncrypted,
      testMode: setting?.testMode ?? true,
      toPhone: parsed.recipientPhone,
      templateName,
      languageCode: template?.languageCode ?? "en_US",
      variables: parsed.variables,
    });

    const log = await db.whatsAppMessageLog.create({
      data: {
        collegeId,
        studentId: parsed.studentId || null,
        recipientPhone: parsed.recipientPhone,
        eventType: parsed.eventType,
        templateName,
        payload: { variables: parsed.variables },
        status: sendRes.success ? WhatsAppMessageStatus.SENT : WhatsAppMessageStatus.FAILED,
        providerMessageId: sendRes.providerMessageId ?? null,
        errorMessage: sendRes.errorMessage ?? null,
        sentAt: sendRes.success ? new Date() : null,
        nextRetryAt: sendRes.success
          ? null
          : new Date(Date.now() + computeRetryBackoffMinutes(1) * 60 * 1000),
      },
    });

    return NextResponse.json({
      data: log,
      isMockMode: sendRes.isMockMode,
    }, { status: sendRes.success ? 201 : 502 });
  } catch (err) {
    return handleApiError(err);
  }
}
