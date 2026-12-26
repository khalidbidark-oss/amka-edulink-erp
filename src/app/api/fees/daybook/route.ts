import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildCollegeWhere } from "@/lib/tenant";
import type { PaymentMethod } from "@prisma/client";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("fees:read");
    const sp = req.nextUrl.searchParams;
    const requestedCollegeId = sp.get("collegeId")?.trim() || null;
    const courseId = sp.get("courseId")?.trim() || null;
    const method = sp.get("method")?.trim() as PaymentMethod | null;
    const collector = sp.get("collector")?.trim() || null;
    const fromStr = sp.get("from")?.trim() || null;
    const toStr = sp.get("to")?.trim() || null;

    const collegeWhere = buildCollegeWhere(ctx, requestedCollegeId);

    let dateFilter: { gte?: Date; lte?: Date } | undefined;
    if (fromStr || toStr) {
      dateFilter = {};
      if (fromStr) {
        const d = new Date(`${fromStr}T00:00:00.000Z`);
        if (!Number.isNaN(d.getTime())) dateFilter.gte = d;
      }
      if (toStr) {
        const d = new Date(`${toStr}T23:59:59.999Z`);
        if (!Number.isNaN(d.getTime())) dateFilter.lte = d;
      }
    }

    const payments = await db.payment.findMany({
      where: {
        ...collegeWhere,
        status: { in: ["CAPTURED", "VOIDED", "REFUNDED"] },
        ...(ctx.role === "STUDENT" ? { studentId: ctx.studentProfileId ?? "__none__" } : {}),
        ...(method ? { method } : {}),
        ...(courseId ? { student: { courseId } } : {}),
        ...(collector
          ? { receivedByName: { contains: collector, mode: "insensitive" as const } }
          : {}),
        ...(dateFilter ? { paidAt: dateFilter } : {}),
      },
      orderBy: [{ paidAt: "desc" }, { createdAt: "desc" }],
      take: 500,
      include: {
        college: { select: { id: true, code: true, name: true } },
        student: {
          select: {
            id: true,
            fullName: true,
            enrollmentNo: true,
            phone: true,
            course: { select: { id: true, code: true, name: true } },
          },
        },
        receipt: { select: { id: true, receiptNo: true, issuedAt: true } },
        allocations: {
          include: {
            installment: {
              include: { assignment: { select: { id: true, title: true } } },
            },
          },
        },
      },
    });

    const totals = {
      cash: 0,
      upi: 0,
      bank: 0,
      cheque: 0,
      card: 0,
      online: 0,
      netCollected: 0,
      voidedTotal: 0,
      count: payments.length,
    };

    for (const p of payments) {
      const amt = Number(p.amount);
      if (p.status === "CAPTURED") {
        totals.netCollected += amt;
        if (p.method === "CASH") totals.cash += amt;
        else if (p.method === "UPI") totals.upi += amt;
        else if (p.method === "BANK_TRANSFER") totals.bank += amt;
        else if (p.method === "CHEQUE") totals.cheque += amt;
        else if (p.method === "CARD") totals.card += amt;
        else totals.online += amt;
      } else if (p.status === "VOIDED" || p.status === "REFUNDED") {
        totals.voidedTotal += amt;
      }
    }

    return NextResponse.json(
      { data: payments, totals },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
