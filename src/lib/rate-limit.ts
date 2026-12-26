import { db } from "@/lib/db";

interface MemoryBucket {
  count: number;
  resetAt: number;
}

const memoryBuckets = new Map<string, MemoryBucket>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: Date;
}

/**
 * Rate limiter backed by PostgreSQL RateLimitBucket with in-memory fallback
 * if called before DB migrations or during transient DB errors.
 */
export async function checkRateLimit(
  key: string,
  limit: number,
  windowSeconds: number
): Promise<RateLimitResult> {
  const now = new Date();
  const nextReset = new Date(now.getTime() + windowSeconds * 1000);

  try {
    const existing = await db.rateLimitBucket.findUnique({ where: { key } });

    if (!existing || existing.resetAt <= now) {
      const updated = await db.rateLimitBucket.upsert({
        where: { key },
        create: { key, count: 1, resetAt: nextReset },
        update: { count: 1, resetAt: nextReset },
      });
      return {
        allowed: true,
        remaining: Math.max(0, limit - 1),
        resetAt: updated.resetAt,
      };
    }

    if (existing.count >= limit) {
      return { allowed: false, remaining: 0, resetAt: existing.resetAt };
    }

    const updated = await db.rateLimitBucket.update({
      where: { key },
      data: { count: { increment: 1 } },
    });

    return {
      allowed: true,
      remaining: Math.max(0, limit - updated.count),
      resetAt: updated.resetAt,
    };
  } catch {
    const nowMs = now.getTime();
    const bucket = memoryBuckets.get(key);
    if (!bucket || bucket.resetAt <= nowMs) {
      memoryBuckets.set(key, { count: 1, resetAt: nextReset.getTime() });
      return { allowed: true, remaining: Math.max(0, limit - 1), resetAt: nextReset };
    }
    if (bucket.count >= limit) {
      return { allowed: false, remaining: 0, resetAt: new Date(bucket.resetAt) };
    }
    bucket.count += 1;
    return {
      allowed: true,
      remaining: Math.max(0, limit - bucket.count),
      resetAt: new Date(bucket.resetAt),
    };
  }
}
