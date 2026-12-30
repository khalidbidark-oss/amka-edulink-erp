import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import {
  ensureCollegeSubscriptions2026Schema,
  generateNextRentInvoiceNo,
} from "@/lib/college-subscriptions";
import { toNum } from "@/lib/agent-fixed-rates";
import { getIstDateKey } from "@/lib/ist-date";

export const dynamic = "force-dynamic";

const createInvoiceSchema = z.object({
  collegeId: z.string().trim().min(1, "College is required"),
  billingPeriodLabel: z.string().trim().min(2, "Billing period is required").max(160),
  baseAmountInr: z.coerce.number().positive("Base rent must be > 0"),
  gstAmountInr: z.coerce.number().min(0).optional().default(0),
  dueDate: z.string().trim().optional().nullable(),
  remarks: z.string().trim().max(500).optional().nullable(),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    await ensureCollegeSubscriptions2026Schema();

    const { searchParams } = new URL(req.url);
    const collegeId = searchParams.get("collegeId")?.trim() || undefined;

    const [invoices, colleges] = await Promise.all([
      db.collegeSubscriptionInvoice.findMany({
        where: { ...(collegeId ? { collegeId } : {}) },
        include: {
          college: { select: { id: true, name: true, code: true } },
          depositAccount: { select: { id: true, name: true } },
        },
        orderBy: [{ invoiceDate: "desc" }, { createdAt: "desc" }],
      }),
      db.college.findMany({
        where: { isActive: true },
        select: { id: true, name: true, code: true },
        orderBy: { name: "asc" },
      }),
    ]);

    return NextResponse.json(
      {
        invoices: invoices.map((inv) => ({
          id: inv.id,
          invoiceNo: inv.invoiceNo,
          collegeId: inv.collegeId,
          collegeName: inv.college.name,
          collegeCode: inv.college.code,
          billingPeriodLabel: inv.billingPeriodLabel,
          invoiceDate: inv.invoiceDate.toISOString().slice(0, 10),
          dueDate: inv.dueDate ? inv.dueDate.toISOString().slice(0, 10) : null,
          baseAmountInr: toNum(inv.baseAmountInr),
          gstAmountInr: toNum(inv.gstAmountInr),
          totalAmountInr: toNum(inv.totalAmountInr),
          paidAmountInr: toNum(inv.paidAmountInr),
          paymentStatus: inv.paymentStatus,
          paymentMode: inv.paymentMode,
          referenceUtr: inv.referenceUtr,
          depositAccountName: inv.depositAccount?.name ?? null,
          remarks: inv.remarks,
        })),
        colleges,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    await ensureCollegeSubscriptions2026Schema();

    const parsed = createInvoiceSchema.parse(await req.json());

    // Ensure college has a subscription row
    const sub = await db.collegeSubscription.upsert({
      where: { collegeId: parsed.collegeId },
      update: {},
      create: {
        collegeId: parsed.collegeId,
        isRentedClient: true,
        subscriptionStatus: "ACTIVE",
        rentAmountInr: parsed.baseAmountInr,
        enabledModulesJson: [],
        updatedBy: ctx.userId,
      },
    });

    const invoiceNo = await generateNextRentInvoiceNo(db);
    const totalAmountInr = parsed.baseAmountInr + (parsed.gstAmountInr || 0);
    const dateKey = getIstDateKey();

    const created = await db.collegeSubscriptionInvoice.create({
      data: {
        invoiceNo,
        collegeId: parsed.collegeId,
        subscriptionId: sub.id,
        billingPeriodLabel: parsed.billingPeriodLabel,
        invoiceDate: new Date(`${dateKey}T00:00:00.000Z`),
        dueDate: parsed.dueDate ? new Date(`${parsed.dueDate}T00:00:00.000Z`) : null,
        baseAmountInr: parsed.baseAmountInr,
        gstAmountInr: parsed.gstAmountInr || 0,
        totalAmountInr,
        paidAmountInr: 0,
        paymentStatus: "UNPAID",
        remarks: parsed.remarks || null,
        createdBy: ctx.userId,
      },
    });

    await writeAuditLog({
      ctx,
      collegeId: parsed.collegeId,
      module: "subscriptions",
      action: "CREATE_RENT_INVOICE",
      entityType: "CollegeSubscriptionInvoice",
      entityId: created.id,
      ipAddress: await getRequestIp(),
      newValue: { invoiceNo, totalAmountInr },
    });

    return NextResponse.json({ invoice: created }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
