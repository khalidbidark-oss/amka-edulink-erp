import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import {
  ensureCollegeSubscriptions2026Schema,
} from "@/lib/college-subscriptions";
import { sanitizeCollegeModuleKeys } from "@/lib/college-modules";
import { toNum } from "@/lib/agent-fixed-rates";

export const dynamic = "force-dynamic";

const upsertSubscriptionSchema = z.object({
  collegeId: z.string().trim().min(1, "College is required"),
  planId: z.string().trim().optional().nullable(),
  isRentedClient: z.boolean().optional().default(true),
  subscriptionStatus: z
    .enum(["ACTIVE", "TRIAL", "GRACE", "SUSPENDED", "EXPIRED"])
    .optional()
    .default("ACTIVE"),
  billingCycle: z.enum(["MONTHLY", "QUARTERLY", "YEARLY"]).optional().default("YEARLY"),
  rentAmountInr: z.coerce.number().min(0).optional().default(0),
  startDate: z.string().trim().optional().nullable(),
  expiryDate: z.string().trim().optional().nullable(),
  maxStudents: z.coerce.number().int().positive().optional().nullable(),
  maxStaff: z.coerce.number().int().positive().optional().nullable(),
  enabledModules: z.array(z.string()).default([]),
  suspensionReason: z.string().trim().max(400).optional().nullable(),
  notes: z.string().trim().max(600).optional().nullable(),
});

export async function GET() {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden: Super Admin only" }, { status: 403 });
    }
    await ensureCollegeSubscriptions2026Schema();

    const [colleges, plans, subscriptions, invoices, userCounts] = await Promise.all([
      db.college.findMany({
        where: { isCentralIntake: false },
        select: { id: true, name: true, code: true, city: true, state: true, isActive: true },
        orderBy: { name: "asc" },
      }),
      db.erpSubscriptionPlan.findMany({
        where: { isActive: true },
        orderBy: { priceInr: "asc" },
      }),
      db.collegeSubscription.findMany({
        include: { plan: { select: { id: true, planName: true } } },
      }),
      db.collegeSubscriptionInvoice.findMany({
        where: { paymentStatus: { not: "VOID" } },
        select: { collegeId: true, totalAmountInr: true, paidAmountInr: true, paymentStatus: true },
      }),
      db.user.groupBy({
        by: ["collegeId"],
        where: { collegeId: { not: null }, isActive: true, role: { notIn: ["AGENT", "STUDENT"] } },
        _count: { id: true },
      }),
    ]);

    const subByCollege = new Map(subscriptions.map((s) => [s.collegeId, s]));
    const loginCountByCollege = new Map(userCounts.map((u) => [u.collegeId!, u._count.id]));
    const rentStatsByCollege = new Map<string, { billed: number; paid: number }>();
    for (const inv of invoices) {
      const cur = rentStatsByCollege.get(inv.collegeId) ?? { billed: 0, paid: 0 };
      cur.billed += toNum(inv.totalAmountInr);
      cur.paid += toNum(inv.paidAmountInr);
      rentStatsByCollege.set(inv.collegeId, cur);
    }

    const now = new Date();
    const in30Days = new Date(now.getTime() + 30 * 86400000);

    const rows = colleges.map((c) => {
      const sub = subByCollege.get(c.id);
      const rs = rentStatsByCollege.get(c.id) ?? { billed: 0, paid: 0 };
      const enabledModules = sub ? sanitizeCollegeModuleKeys(sub.enabledModulesJson) : [];
      return {
        collegeId: c.id,
        collegeName: c.name,
        collegeCode: c.code,
        location: [c.city, c.state].filter(Boolean).join(", ") || null,
        collegeIsActive: c.isActive,
        subscriptionId: sub?.id ?? null,
        isRentedClient: sub?.isRentedClient ?? false,
        planId: sub?.planId ?? null,
        planName: sub?.plan?.planName ?? (sub ? "Custom" : "Not Provisioned"),
        subscriptionStatus: sub?.subscriptionStatus ?? "UNPROVISIONED",
        billingCycle: sub?.billingCycle ?? "YEARLY",
        rentAmountInr: sub ? toNum(sub.rentAmountInr) : 0,
        startDate: sub?.startDate ? sub.startDate.toISOString().slice(0, 10) : null,
        expiryDate: sub?.expiryDate ? sub.expiryDate.toISOString().slice(0, 10) : null,
        maxStudents: sub?.maxStudents ?? null,
        maxStaff: sub?.maxStaff ?? null,
        enabledModules,
        activeLogins: loginCountByCollege.get(c.id) ?? 0,
        rentBilled: rs.billed,
        rentCollected: rs.paid,
        rentDue: Math.max(0, rs.billed - rs.paid),
        suspensionReason: sub?.suspensionReason ?? null,
        notes: sub?.notes ?? null,
      };
    });

    const activeClientColleges = rows.filter(
      (r) => r.subscriptionId && r.subscriptionStatus === "ACTIVE"
    ).length;
    const trialOrExpiring = rows.filter((r) => {
      if (!r.subscriptionId) return false;
      if (r.subscriptionStatus === "TRIAL") return true;
      if (r.expiryDate) {
        const exp = new Date(r.expiryDate);
        return exp >= now && exp <= in30Days;
      }
      return false;
    }).length;
    const suspendedColleges = rows.filter(
      (r) => r.subscriptionStatus === "SUSPENDED" || r.subscriptionStatus === "EXPIRED"
    ).length;
    const totalRentValue = rows.reduce((s, r) => s + r.rentAmountInr, 0);
    const totalRentCollected = rows.reduce((s, r) => s + r.rentCollected, 0);
    const totalRentPending = rows.reduce((s, r) => s + r.rentDue, 0);

    return NextResponse.json(
      {
        kpis: {
          activeClientColleges,
          trialOrExpiring,
          suspendedColleges,
          totalRentValue,
          totalRentCollected,
          totalRentPending,
        },
        colleges: rows,
        plans: plans.map((p) => ({
          id: p.id,
          planName: p.planName,
          billingCycle: p.billingCycle,
          priceInr: toNum(p.priceInr),
          maxStudents: p.maxStudents,
          maxStaff: p.maxStaff,
          enabledModules: sanitizeCollegeModuleKeys(p.enabledModulesJson),
          description: p.description,
        })),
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
      return NextResponse.json({ error: "Forbidden: Super Admin only" }, { status: 403 });
    }
    await ensureCollegeSubscriptions2026Schema();

    const parsed = upsertSubscriptionSchema.parse(await req.json());
    const cleanModules = sanitizeCollegeModuleKeys(parsed.enabledModules);

    const saved = await db.collegeSubscription.upsert({
      where: { collegeId: parsed.collegeId },
      update: {
        planId: parsed.planId || null,
        isRentedClient: parsed.isRentedClient,
        subscriptionStatus: parsed.subscriptionStatus,
        billingCycle: parsed.billingCycle,
        rentAmountInr: parsed.rentAmountInr,
        startDate: parsed.startDate ? new Date(parsed.startDate) : undefined,
        expiryDate: parsed.expiryDate ? new Date(parsed.expiryDate) : null,
        maxStudents: parsed.maxStudents ?? null,
        maxStaff: parsed.maxStaff ?? null,
        enabledModulesJson: cleanModules as unknown as object,
        suspensionReason: parsed.suspensionReason || null,
        notes: parsed.notes || null,
        updatedBy: ctx.userId,
      },
      create: {
        collegeId: parsed.collegeId,
        planId: parsed.planId || null,
        isRentedClient: parsed.isRentedClient,
        subscriptionStatus: parsed.subscriptionStatus,
        billingCycle: parsed.billingCycle,
        rentAmountInr: parsed.rentAmountInr,
        startDate: parsed.startDate ? new Date(parsed.startDate) : new Date(),
        expiryDate: parsed.expiryDate ? new Date(parsed.expiryDate) : null,
        maxStudents: parsed.maxStudents ?? null,
        maxStaff: parsed.maxStaff ?? null,
        enabledModulesJson: cleanModules as unknown as object,
        suspensionReason: parsed.suspensionReason || null,
        notes: parsed.notes || null,
        updatedBy: ctx.userId,
      },
    });

    await writeAuditLog({
      ctx,
      collegeId: parsed.collegeId,
      module: "subscriptions",
      action: "UPSERT_COLLEGE_SUBSCRIPTION",
      entityType: "CollegeSubscription",
      entityId: saved.id,
      ipAddress: await getRequestIp(),
      newValue: {
        subscriptionStatus: saved.subscriptionStatus,
        enabledModuleCount: cleanModules.length,
        rentAmountInr: parsed.rentAmountInr,
      },
    });

    return NextResponse.json({ subscription: saved });
  } catch (error) {
    return handleApiError(error);
  }
}
