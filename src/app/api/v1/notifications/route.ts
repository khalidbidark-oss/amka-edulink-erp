import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { ensurePhase5Engines2026Schema } from "@/lib/phase5-bootstrap";

export const dynamic = "force-dynamic";

const markReadSchema = z.object({
  id: z.string().trim().optional(),
  markAll: z.boolean().optional(),
});

export async function GET() {
  try {
    const ctx = await requireAuth();
    await ensurePhase5Engines2026Schema();

    const [notifications, unreadCount] = await Promise.all([
      db.inAppNotification.findMany({
        where: { recipientUserId: ctx.userId },
        orderBy: { createdAt: "desc" },
        take: 25,
      }),
      db.inAppNotification.count({
        where: { recipientUserId: ctx.userId, isRead: false },
      }),
    ]);

    return NextResponse.json(
      { notifications, unreadCount },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    await ensurePhase5Engines2026Schema();

    const parsed = markReadSchema.parse(await req.json());
    const now = new Date();

    if (parsed.markAll) {
      await db.inAppNotification.updateMany({
        where: { recipientUserId: ctx.userId, isRead: false },
        data: { isRead: true, readAt: now },
      });
    } else if (parsed.id) {
      // Strict ownership check: only recipientUserId can mark their own notification
      await db.inAppNotification.updateMany({
        where: { id: parsed.id, recipientUserId: ctx.userId },
        data: { isRead: true, readAt: now },
      });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
