import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError, parsePagination } from "@/lib/api-response";
import { buildCollegeWhere, resolveWriteCollegeId } from "@/lib/tenant";
import { ensureAccountingMaster2026Schema } from "@/lib/accounting-master-bootstrap";
import {
  AccountingEngineError,
  postJournalVoucherInTx,
} from "@/lib/accounting-engine";

export const dynamic = "force-dynamic";

const createVoucherSchema = z.object({
  collegeId: z.string().trim().optional().nullable(),
  campusId: z.string().trim().optional().nullable(),
  voucherTypeCode: z.string().trim().min(2).max(32),
  voucherDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format"),
  narration: z.string().trim().min(3, "Narration is required").max(500),
  idempotencyKey: z.string().trim().max(120).optional().nullable(),
  isInterEntity: z.boolean().optional().default(false),
  requestedStatus: z.enum(["DRAFT", "PENDING_APPROVAL", "POSTED"]).optional(),
  lines: z
    .array(
      z.object({
        accountId: z.string().trim().min(1),
        debit: z.coerce.number().min(0).default(0),
        credit: z.coerce.number().min(0).default(0),
        costCentreId: z.string().trim().optional().nullable(),
        lineNote: z.string().trim().max(240).optional().nullable(),
      })
    )
    .min(2, "At least 2 lines are required"),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("accounts:read");
    if (ctx.role === "AGENT" || ctx.role === "STUDENT") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    await ensureAccountingMaster2026Schema();

    const sp = req.nextUrl.searchParams;
    const { page, limit, skip, search } = parsePagination(sp);
    const collegeId = sp.get("collegeId")?.trim() || null;
    const status = sp.get("status")?.trim().toUpperCase() || null;
    const voucherType = sp.get("voucherType")?.trim().toUpperCase() || null;
    const financialYearId = sp.get("financialYearId")?.trim() || null;
    const dateFrom = sp.get("from")?.trim() || null;
    const dateTo = sp.get("to")?.trim() || null;

    const tenantWhere = buildCollegeWhere(ctx, collegeId && collegeId !== "ALL" ? collegeId : null);
    const where = {
      ...tenantWhere,
      ...(status ? { status } : {}),
      ...(voucherType ? { voucherType: voucherType as never } : {}),
      ...(financialYearId ? { financialYearId } : {}),
      ...(dateFrom || dateTo
        ? {
            voucherDate: {
              ...(dateFrom ? { gte: new Date(`${dateFrom}T00:00:00.000Z`) } : {}),
              ...(dateTo ? { lte: new Date(`${dateTo}T23:59:59.999Z`) } : {}),
            },
          }
        : {}),
      ...(search
        ? {
            OR: [
              { voucherNo: { contains: search, mode: "insensitive" as const } },
              { narration: { contains: search, mode: "insensitive" as const } },
              {
                lines: {
                  some: {
                    account: {
                      OR: [
                        { name: { contains: search, mode: "insensitive" as const } },
                        { code: { contains: search, mode: "insensitive" as const } },
                      ],
                    },
                  },
                },
              },
            ],
          }
        : {}),
    };

    const [data, total] = await Promise.all([
      db.journalVoucher.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ voucherDate: "desc" }, { createdAt: "desc" }],
        include: {
          college: { select: { id: true, name: true, code: true } },
          lines: {
            include: {
              account: { select: { id: true, code: true, name: true, group: true } },
            },
          },
        },
      }),
      db.journalVoucher.count({ where }),
    ]);

    return NextResponse.json(
      {
        data: data.map((v) => ({
          ...v,
          totalDebit: String(v.totalDebit),
          totalCredit: String(v.totalCredit),
          lines: v.lines.map((l) => ({
            ...l,
            debit: String(l.debit),
            credit: String(l.credit),
          })),
        })),
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("accounts:write");
    if (ctx.role === "AGENT" || ctx.role === "STUDENT") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    await ensureAccountingMaster2026Schema();

    const body = await req.json();
    const parsed = createVoucherSchema.parse(body);
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    const targetCollegeId =
      parsed.collegeId && parsed.collegeId !== "HQ"
        ? resolveWriteCollegeId(ctx, parsed.collegeId)
        : isSuperAdmin
          ? null
          : resolveWriteCollegeId(ctx, null);

    const correlationId = req.headers.get("x-request-id") || undefined;

    const result = await db.$transaction(async (tx) => {
      return postJournalVoucherInTx(tx, {
        organizationId: ctx.organizationId,
        collegeId: targetCollegeId,
        campusId: parsed.campusId || null,
        voucherTypeCode: parsed.voucherTypeCode,
        voucherDate: new Date(`${parsed.voucherDate}T00:00:00.000Z`),
        narration: parsed.narration,
        idempotencyKey: parsed.idempotencyKey || null,
        isInterEntity: parsed.isInterEntity,
        requestedStatus: parsed.requestedStatus,
        isSystemAutoPost: false,
        createdById: ctx.userId,
        actorEmail: ctx.email,
        actorRole: ctx.role,
        correlationId,
        lines: parsed.lines,
      });
    });

    return NextResponse.json(
      {
        data: result.voucher,
        replayed: result.replayed,
        message: result.replayed
          ? `Idempotent replay: Voucher ${result.voucher.voucherNo}`
          : `Voucher ${result.voucher.voucherNo} (${result.voucher.status})`,
      },
      { status: result.replayed ? 200 : 201 }
    );
  } catch (err) {
    if (err instanceof AccountingEngineError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return handleApiError(err);
  }
}
