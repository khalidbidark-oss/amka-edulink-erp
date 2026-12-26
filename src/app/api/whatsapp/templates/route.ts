import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere, resolveWriteCollegeId } from "@/lib/tenant";
import { whatsappTemplateSchema } from "@/lib/validators/phase7";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("whatsapp:read");
    const where = buildCollegeWhere(ctx, req.nextUrl.searchParams.get("collegeId"));
    const data = await db.whatsAppTemplate.findMany({
      where,
      orderBy: { eventType: "asc" },
      include: { college: { select: { code: true } } },
    });
    return NextResponse.json({ data });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("whatsapp:manage");
    const body = await req.json();
    const parsed = whatsappTemplateSchema.parse(body);
    const collegeId = resolveWriteCollegeId(ctx, parsed.collegeId);

    const upserted = await db.whatsAppTemplate.upsert({
      where: { collegeId_eventType: { collegeId, eventType: parsed.eventType } },
      update: {
        metaTemplateName: parsed.metaTemplateName,
        languageCode: parsed.languageCode,
        sampleBody: parsed.sampleBody,
        isActive: parsed.isActive ?? true,
      },
      create: {
        collegeId,
        eventType: parsed.eventType,
        metaTemplateName: parsed.metaTemplateName,
        languageCode: parsed.languageCode,
        sampleBody: parsed.sampleBody,
        isActive: parsed.isActive ?? true,
      },
    });
    return NextResponse.json({ data: upserted }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
