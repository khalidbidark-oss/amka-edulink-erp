import crypto from "node:crypto";
import { headers } from "next/headers";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { AuthContext } from "@/lib/tenant";

interface AuditInput {
  ctx?: AuthContext | null;
  organizationId?: string | null;
  collegeId?: string | null;
  actorUserId?: string | null;
  actorEmail?: string | null;
  actorRole?: string | null;
  module: string;
  action: string;
  entityType: string;
  entityId: string;
  correlationId?: string | null;
  oldValue?: unknown;
  newValue?: unknown;
  ipAddress?: string | null;
}

const REDACTED_FIELDS = new Set([
  "passwordHash",
  "password",
  "encryptedPassword",
  "passwordEncrypted",
  "tokenHash",
  "otpHash",
  "accessTokenEncrypted",
  "aadhaarEncrypted",
  "secret",
]);

let auditSchemaReadyPromise: Promise<void> | null = null;

/**
 * Idempotently ensures Phase 1 AuditLog columns exist on live PostgreSQL
 * before persisting audit entries.
 */
export async function ensureAuditLog2026Schema(): Promise<void> {
  if (!auditSchemaReadyPromise) {
    auditSchemaReadyPromise = (async () => {
      try {
        await db.$executeRawUnsafe(
          `ALTER TABLE "AuditLog" ADD COLUMN IF NOT EXISTS "organizationId" TEXT;`
        );
        await db.$executeRawUnsafe(
          `ALTER TABLE "AuditLog" ADD COLUMN IF NOT EXISTS "correlationId" TEXT;`
        );
        await db.$executeRawUnsafe(
          `CREATE INDEX IF NOT EXISTS "AuditLog_organizationId_createdAt_idx" ON "AuditLog"("organizationId", "createdAt");`
        );
        await db.$executeRawUnsafe(
          `CREATE INDEX IF NOT EXISTS "AuditLog_correlationId_idx" ON "AuditLog"("correlationId");`
        );
      } catch (err) {
        auditSchemaReadyPromise = null;
        throw err;
      }
    })();
  }
  return auditSchemaReadyPromise;
}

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

async function resolveCorrelationId(explicit?: string | null): Promise<string> {
  if (explicit && explicit.trim()) return explicit.trim().slice(0, 128);
  try {
    const h = await headers();
    const headerId = h.get("x-request-id") || h.get("x-correlation-id");
    if (headerId && headerId.trim()) return headerId.trim().slice(0, 128);
  } catch {
    // Outside Next.js request context (CLI/tests)
  }
  return crypto.randomUUID();
}

export async function writeAuditLog(input: AuditInput): Promise<void> {
  try {
    await ensureAuditLog2026Schema();
    const correlationId = await resolveCorrelationId(input.correlationId);
    await db.auditLog.create({
      data: {
        organizationId: input.organizationId ?? input.ctx?.organizationId ?? null,
        collegeId: input.collegeId ?? input.ctx?.collegeId ?? null,
        actorUserId: input.actorUserId ?? input.ctx?.userId ?? null,
        actorEmail: input.actorEmail ?? input.ctx?.email ?? null,
        actorRole: input.actorRole ?? input.ctx?.role ?? null,
        module: input.module,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        correlationId,
        oldValue: sanitizeForAudit(input.oldValue),
        newValue: sanitizeForAudit(input.newValue),
        ipAddress: input.ipAddress ?? null,
      },
    });
  } catch (err) {
    console.error("[AuditLog] Failed to persist audit entry:", err);
  }
}
