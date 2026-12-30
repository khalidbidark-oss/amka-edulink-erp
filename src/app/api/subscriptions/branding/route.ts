import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { ensureCollegeSubscriptions2026Schema } from "@/lib/college-subscriptions";

export const dynamic = "force-dynamic";

const brandingSchema = z.object({
  collegeId: z.string().trim().min(1, "College is required"),
  customBrandName: z.string().trim().max(140).optional().nullable(),
  customLogoUrl: z.string().trim().max(500).optional().nullable(),
  customHeaderSubtitle: z.string().trim().max(160).optional().nullable(),
  customAddress: z.string().trim().max(300).optional().nullable(),
  customPhone: z.string().trim().max(40).optional().nullable(),
  customEmail: z.string().trim().max(120).optional().nullable(),
});

export async function GET() {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    await ensureCollegeSubscriptions2026Schema();

    const [colleges, subs] = await Promise.all([
      db.college.findMany({
        select: { id: true, name: true, code: true, city: true, state: true },
        orderBy: { name: "asc" },
      }),
      db.collegeSubscription.findMany({
        select: {
          collegeId: true,
          customBrandName: true,
          customLogoUrl: true,
          customHeaderSubtitle: true,
          customAddress: true,
          customPhone: true,
          customEmail: true,
        },
      }),
    ]);

    const subMap = new Map(subs.map((s) => [s.collegeId, s]));
    return NextResponse.json(
      {
        colleges: colleges.map((c) => {
          const s = subMap.get(c.id);
          return {
            collegeId: c.id,
            collegeName: c.name,
            collegeCode: c.code,
            customBrandName: s?.customBrandName ?? "",
            customLogoUrl: s?.customLogoUrl ?? "",
            customHeaderSubtitle: s?.customHeaderSubtitle ?? "",
            customAddress: s?.customAddress ?? ([c.city, c.state].filter(Boolean).join(", ") || ""),
            customPhone: s?.customPhone ?? "",
            customEmail: s?.customEmail ?? "",
          };
        }),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    await ensureCollegeSubscriptions2026Schema();

    const parsed = brandingSchema.parse(await req.json());
    const saved = await db.collegeSubscription.upsert({
      where: { collegeId: parsed.collegeId },
      update: {
        customBrandName: parsed.customBrandName || null,
        customLogoUrl: parsed.customLogoUrl || null,
        customHeaderSubtitle: parsed.customHeaderSubtitle || null,
        customAddress: parsed.customAddress || null,
        customPhone: parsed.customPhone || null,
        customEmail: parsed.customEmail || null,
        updatedBy: ctx.userId,
      },
      create: {
        collegeId: parsed.collegeId,
        isRentedClient: true,
        subscriptionStatus: "ACTIVE",
        enabledModulesJson: [],
        customBrandName: parsed.customBrandName || null,
        customLogoUrl: parsed.customLogoUrl || null,
        customHeaderSubtitle: parsed.customHeaderSubtitle || null,
        customAddress: parsed.customAddress || null,
        customPhone: parsed.customPhone || null,
        customEmail: parsed.customEmail || null,
        updatedBy: ctx.userId,
      },
    });

    await writeAuditLog({
      ctx,
      collegeId: parsed.collegeId,
      module: "subscriptions",
      action: "UPDATE_COLLEGE_BRANDING",
      entityType: "CollegeSubscription",
      entityId: saved.id,
      ipAddress: await getRequestIp(),
      newValue: { customBrandName: saved.customBrandName },
    });

    return NextResponse.json({ branding: saved });
  } catch (error) {
    return handleApiError(error);
  }
}
