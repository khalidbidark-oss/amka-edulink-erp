import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { cleanupOrDeleteStudentInTx, TX_OPTIONS } from "@/lib/student-cleanup";

export const dynamic = "force-dynamic";

const schema = z.object({
  ids: z.array(z.string().trim().min(1)).min(1).max(100),
  force: z.boolean().optional().default(false),
  reason: z.string().trim().max(300).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("admissions:write");
    if (String(ctx.role ?? "").trim().toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin can bulk delete students." },
        { status: 403 }
      );
    }

    const parsed = schema.parse(await req.json());
    if (parsed.force && (!parsed.reason || parsed.reason.trim().length < 3)) {
      return NextResponse.json(
        { error: "Mandatory reason required for Force Bulk Delete." },
        { status: 400 }
      );
    }

    const ids = Array.from(new Set(parsed.ids));
    const ipAddress = await getRequestIp();

    let deletedCount = 0;
    const skippedPaid: string[] = [];

    for (const id of ids) {
      const outcome = await db.$transaction(async (tx) => {
        return cleanupOrDeleteStudentInTx(tx, {
          studentId: id,
          mode: parsed.force ? "force_delete" : "permanent",
          reason: parsed.reason || "Bulk delete by Super Admin",
          actor: { userId: ctx.userId, email: ctx.email, role: ctx.role },
          ipAddress,
        });
      }, TX_OPTIONS);

      if ("error" in outcome) {
        if ("requiresForce" in outcome && outcome.requiresForce) {
          skippedPaid.push(id);
        }
      } else {
        deletedCount += 1;
      }
    }

    return NextResponse.json({
      success: true,
      deletedCount,
      skippedPaidCount: skippedPaid.length,
      message:
        skippedPaid.length > 0
          ? `Deleted ${deletedCount} student(s). Skipped ${skippedPaid.length} student(s) who have paid fee receipts (use Deactivate or Force Delete individually).`
          : `Deleted ${deletedCount} student(s) and cleaned up their hostel/transport/fee links.`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
