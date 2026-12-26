import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { AuthContext } from "@/lib/tenant";

interface AuditInput {
  ctx?: AuthContext | null;
  collegeId?: string | null;
  actorUserId?: string | null;
  actorEmail?: string | null;
  actorRole?: string | null;
  module: string;
  action: string;
  entityType: string;
  entityId: string;
  oldValue?: unknown;
  newValue?: unknown;
  ipAddress?: string | null;
}

const REDACTED_FIELDS = new Set([
  "passwordHash",
  "password",
  "tokenHash",
  "otpHash",
  "accessTokenEncrypted",
  "aadhaarEncrypted",
]);

function sanitizeForAudit(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === undefined || value === null) return undefined;
  try {
    const json = JSON.parse(
      JSON.stringify(value, (key, val) => {
        if (REDACTED_FIELDS.has(key)) return "[REDACTED]";
        if (typeof val === "bigint") return val.toString();
        return val;
      })
    );
    return json as Prisma.InputJsonValue;
  } catch {
    return undefined;
  }
}

export async function writeAuditLog(input: AuditInput): Promise<void> {
  try {
    await db.auditLog.create({
      data: {
        collegeId: input.collegeId ?? input.ctx?.collegeId ?? null,
        actorUserId: input.actorUserId ?? input.ctx?.userId ?? null,
        actorEmail: input.actorEmail ?? input.ctx?.email ?? null,
        actorRole: input.actorRole ?? input.ctx?.role ?? null,
        module: input.module,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        oldValue: sanitizeForAudit(input.oldValue),
        newValue: sanitizeForAudit(input.newValue),
        ipAddress: input.ipAddress ?? null,
      },
    });
  } catch (err) {
    console.error("[AuditLog] Failed to persist audit entry:", err);
  }
}
