import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth, requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";

export const dynamic = "force-dynamic";

const settingSchema = z.object({
  collegeId: z.string().min(1),
  accessionPrefix: z.string().trim().toUpperCase().max(24).optional().nullable(),
  studentMaxBooks: z.coerce.number().int().min(1).max(20).default(3),
  studentLoanDays: z.coerce.number().int().min(1).max(90).default(14),
  facultyMaxBooks: z.coerce.number().int().min(1).max(30).default(6),
  facultyLoanDays: z.coerce.number().int().min(1).max(180).default(30),
  finePerDayInr: z.coerce.number().min(0).max(500).default(5),
  maxRenewals: z.coerce.number().int().min(0).max(10).default(2),
});

export async function GET() {
  try {
    await requirePermission("library:read");
    const data = await db.librarySetting.findMany();
    return NextResponse.json({ data }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden: Only Super Admin can update library rules." }, { status: 403 });
    }
    const parsed = settingSchema.parse(await req.json());
    const saved = await db.librarySetting.upsert({
      where: { collegeId: parsed.collegeId },
      create: { ...parsed, accessionPrefix: parsed.accessionPrefix || null },
      update: {
        accessionPrefix: parsed.accessionPrefix || null,
        studentMaxBooks: parsed.studentMaxBooks,
        studentLoanDays: parsed.studentLoanDays,
        facultyMaxBooks: parsed.facultyMaxBooks,
        facultyLoanDays: parsed.facultyLoanDays,
        finePerDayInr: parsed.finePerDayInr,
        maxRenewals: parsed.maxRenewals,
      },
    });
    return NextResponse.json({ data: saved, message: "Library loan rules saved!" });
  } catch (err) {
    return handleApiError(err);
  }
}
