import { db } from "@/lib/db";
import { ensurePhase5Engines2026Schema } from "@/lib/phase5-bootstrap";

export type NotificationCategory =
  | "ADMISSION"
  | "APPROVAL"
  | "PAYMENT"
  | "AGENT"
  | "WORKFLOW"
  | "SYSTEM";

export async function sendInAppNotification(input: {
  recipientUserId: string;
  category: NotificationCategory;
  title: string;
  message: string;
  organizationId?: string | null;
  collegeId?: string | null;
  actionUrl?: string | null;
  entityType?: string | null;
  entityId?: string | null;
}): Promise<void> {
  try {
    await ensurePhase5Engines2026Schema();
    await db.inAppNotification.create({
      data: {
        recipientUserId: input.recipientUserId,
        organizationId: input.organizationId ?? null,
        collegeId: input.collegeId ?? null,
        category: input.category,
        title: input.title,
        message: input.message,
        actionUrl: input.actionUrl ?? null,
        entityType: input.entityType ?? null,
        entityId: input.entityId ?? null,
      },
    });
  } catch (err) {
    console.error("[Notifications] Failed to create notification:", err);
  }
}

export async function notifyUsersByRole(input: {
  roles: string[];
  collegeId?: string | null;
  organizationId?: string | null;
  category: NotificationCategory;
  title: string;
  message: string;
  actionUrl?: string | null;
  entityType?: string | null;
  entityId?: string | null;
}): Promise<void> {
  try {
    await ensurePhase5Engines2026Schema();
    const users = await db.user.findMany({
      where: {
        isActive: true,
        role: { in: input.roles as never[] },
        ...(input.collegeId
          ? { OR: [{ collegeId: input.collegeId }, { collegeId: null }] }
          : {}),
      },
      select: { id: true },
      take: 25,
    });
    if (users.length === 0) return;

    await db.inAppNotification.createMany({
      data: users.map((u) => ({
        recipientUserId: u.id,
        organizationId: input.organizationId ?? null,
        collegeId: input.collegeId ?? null,
        category: input.category,
        title: input.title,
        message: input.message,
        actionUrl: input.actionUrl ?? null,
        entityType: input.entityType ?? null,
        entityId: input.entityId ?? null,
      })),
    });
  } catch (err) {
    console.error("[Notifications] Role notify failed:", err);
  }
}
