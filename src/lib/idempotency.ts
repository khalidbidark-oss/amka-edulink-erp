import type { NextRequest } from "next/server";
import { db } from "@/lib/db";

const MEMORY_LOCKS = new Map<string, number>();

export interface IdempotencyAcquireResult {
  acquired: boolean;
  key: string | null;
}

/**
 * Extracts and normalizes an idempotency key from `x-idempotency-key`
 * (or `idempotency-key`) request headers.
 */
export function extractIdempotencyKey(req: NextRequest | Request): string | null {
  const raw =
    req.headers.get("x-idempotency-key") ??
    req.headers.get("idempotency-key");
  if (!raw) return null;
  const trimmed = raw.trim().slice(0, 128);
  return trimmed.length >= 8 ? trimmed : null;
}

/**
 * Acquires a short-lived idempotency lock for financial or approval mutations.
 * Uses PostgreSQL `RateLimitBucket` when available and falls back safely to memory.
 */
export async function acquireIdempotencyLock(
  scope: string,
  rawKey: string | null,
  ttlSeconds = 300
): Promise<IdempotencyAcquireResult> {
  if (!rawKey) return { acquired: true, key: null };

  const bucketKey = `idem:${scope}:${rawKey}`;
  const now = Date.now();
  const expiresAt = new Date(now + ttlSeconds * 1000);

  // Fast in-memory check
  const memExpiry = MEMORY_LOCKS.get(bucketKey);
  if (memExpiry && memExpiry > now) {
    return { acquired: false, key: bucketKey };
  }

  try {
    const existing = await db.rateLimitBucket.findUnique({
      where: { key: bucketKey },
      select: { resetAt: true },
    });

    if (existing && existing.resetAt.getTime() > now) {
      MEMORY_LOCKS.set(bucketKey, existing.resetAt.getTime());
      return { acquired: false, key: bucketKey };
    }

    await db.rateLimitBucket.upsert({
      where: { key: bucketKey },
      update: { count: 1, resetAt: expiresAt },
      create: { key: bucketKey, count: 1, resetAt: expiresAt },
    });
    MEMORY_LOCKS.set(bucketKey, expiresAt.getTime());
    return { acquired: true, key: bucketKey };
  } catch {
    // Fallback to in-memory lock if DB is unavailable
    MEMORY_LOCKS.set(bucketKey, expiresAt.getTime());
    return { acquired: true, key: bucketKey };
  }
}

/**
 * Releases an idempotency lock if a mutation failed before committing.
 */
export async function releaseIdempotencyLock(bucketKey: string | null): Promise<void> {
  if (!bucketKey) return;
  MEMORY_LOCKS.delete(bucketKey);
  try {
    await db.rateLimitBucket.deleteMany({ where: { key: bucketKey } });
  } catch {
    // Ignore cleanup errors
  }
}
