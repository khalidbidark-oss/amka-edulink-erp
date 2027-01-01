import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { ensureAccountingMaster2026Schema } from "@/lib/accounting-master-bootstrap";

export const dynamic = "force-dynamic";

const READ_ROLES = new Set(["SUPER_ADMIN", "ORG_ADMIN", "ACCOUNTANT"]);
const WRITE_ROLES = new Set(["SUPER_ADMIN", "ORG_ADMIN"]);

function assertRead(role: string) {
  if (!READ_ROLES.has(String(role).toUpperCase())) {
    return NextResponse.json(
      { error: "Forbidden: Accounting entity mappings are restricted to Finance & Admin roles." },
      { status: 403 }
    );
  }
  return null;
}

function assertWrite(role: string) {
  if (!WRITE_ROLES.has(String(role).toUpperCase())) {
    return NextResponse.json(
      { error: "Forbidden: Mutating College & Agent accounting mappings is restricted to Super Admin and Org Admin." },
      { status: 403 }
    );
  }
  return null;
}

const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("SAVE_MAPPING"),
    entityType: z.enum(["COLLEGE", "AGENT"]),
    entityId: z.string().trim().min(1),
    costCentreId: z.string().trim().optional().nullable(),
    cashBankAccountBookId: z.string().trim().optional().nullable(),
    settlementLedgerId: z.string().trim().optional().nullable(),
    payoutLedgerId: z.string().trim().optional().nullable(),
    rentIncomeLedgerId: z.string().trim().optional().nullable(),
    isInternalEntity: z.boolean().default(false),
    isActive: z.boolean().default(true),
  }),
  z.object({
    action: z.literal("AUTO_CREATE_COST_CENTRE"),
    entityType: z.enum(["COLLEGE", "AGENT"]),
    entityId: z.string().trim().min(1),
  }),
  z.object({
    action: z.literal("AUTO_CREATE_SUB_LEDGER"),
    entityType: z.enum(["COLLEGE", "AGENT"]),
    entityId: z.string().trim().min(1),
    purpose: z.enum(["COLLEGE_PAYOUT", "AGENT_SETTLEMENT"]).default("COLLEGE_PAYOUT"),
  }),
]);

export async function GET() {
  try {
    const ctx = await requireAuth();
    const denied = assertRead(ctx.role);
    if (denied) return denied;

    await ensureAccountingMaster2026Schema();

    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    const orgFilter = !isSuperAdmin && ctx.organizationId ? { organizationId: ctx.organizationId } : {};

    const [colleges, agents, mappings, costCentres, accountBooks, ledgers, ledger2Agg] =
      await Promise.all([
        db.college.findMany({
          where: { isActive: true, ...orgFilter },
          orderBy: [{ isCentralIntake: "desc" }, { name: "asc" }],
          select: { id: true, name: true, code: true, isCentralIntake: true, organizationId: true },
        }),
        db.agentProfile.findMany({
          where: { status: "ACTIVE", ...orgFilter },
          orderBy: [{ agentCode: "asc" }],
          select: {
            id: true,
            agentCode: true,
            agencyName: true,
            city: true,
            status: true,
            organizationId: true,
            user: { select: { fullName: true } },
          },
        }),
        db.accountingEntityMapping.findMany({
          where: orgFilter,
        }),
        db.costCentre.findMany({
          where: { isActive: true, ...orgFilter },
          orderBy: [{ centreType: "asc" }, { code: "asc" }],
          select: { id: true, code: true, name: true, collegeId: true, centreType: true },
        }),
        db.accountBook.findMany({
          where: { isActive: true },
          orderBy: [{ isTrustHq: "desc" }, { name: "asc" }],
          select: { id: true, name: true, bookType: true, collegeId: true, isTrustHq: true },
        }),
        db.chartOfAccount.findMany({
          where: { isActive: true, accountType: "LEDGER", ...orgFilter },
          orderBy: [{ code: "asc" }],
          select: { id: true, code: true, name: true, group: true },
        }),
        db.agentAmkaPayment.groupBy({
          by: ["agentId"],
          where: { status: "RECORDED" },
          _count: { id: true },
          _sum: { amountInr: true },
        }),
      ]);

    const mappingMap = new Map(mappings.map((m) => [`${m.entityType}:${m.entityId}`, m]));
    const ccByCollege = new Map(costCentres.filter((c) => c.collegeId).map((c) => [c.collegeId!, c.id]));
    const hqCc = costCentres.find((c) => c.centreType === "ORGANIZATION")?.id ?? null;
    const defaultPayoutLedgerId = ledgers.find((l) => l.code === "4020")?.id ?? null;
    const defaultRentLedgerId = ledgers.find((l) => l.code === "3010")?.id ?? null;
    const defaultAgentSettlementLedgerId = ledgers.find((l) => l.code === "2030")?.id ?? null;

    const l2Stats = new Map(
      ledger2Agg.map((row) => [
        row.agentId,
        {
          count: row._count.id,
          totalPaidInr: Number(row._sum.amountInr ?? 0),
        },
      ])
    );

    return NextResponse.json(
      {
        colleges: colleges.map((c) => {
          const m = mappingMap.get(`COLLEGE:${c.id}`);
          return {
            ...c,
            mapping: {
              costCentreId: m?.costCentreId ?? ccByCollege.get(c.id) ?? null,
              cashBankAccountBookId: m?.cashBankAccountBookId ?? null,
              payoutLedgerId: m?.payoutLedgerId ?? defaultPayoutLedgerId,
              rentIncomeLedgerId: c.isCentralIntake ? null : (m?.rentIncomeLedgerId ?? defaultRentLedgerId),
              isInternalEntity: m ? m.isInternalEntity : c.isCentralIntake,
              isActive: m ? m.isActive : true,
            },
          };
        }),
        agents: agents.map((a) => {
          const m = mappingMap.get(`AGENT:${a.id}`);
          const stats = l2Stats.get(a.id) ?? { count: 0, totalPaidInr: 0 };
          return {
            ...a,
            ledger2Stats: stats,
            mapping: {
              costCentreId: m?.costCentreId ?? hqCc,
              cashBankAccountBookId: m?.cashBankAccountBookId ?? null,
              settlementLedgerId: m?.settlementLedgerId ?? defaultAgentSettlementLedgerId,
              isActive: m ? m.isActive : true,
            },
          };
        }),
        costCentres,
        accountBooks,
        ledgers,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[GET /api/v1/accounting-master/entity-mappings] Error:", err);
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    const denied = assertWrite(ctx.role);
    if (denied) return denied;

    await ensureAccountingMaster2026Schema();
    const parsed = bodySchema.parse(await req.json());
    const ipAddress = await getRequestIp();

    const primaryOrg = await db.organization.findFirst({
      where: { OR: [{ code: "ORG-AMKA" }, { isPrimary: true }] },
      select: { id: true },
    });
    const orgId = ctx.organizationId ?? primaryOrg?.id ?? null;

    if (parsed.action === "SAVE_MAPPING") {
      const saved = await db.accountingEntityMapping.upsert({
        where: {
          entityType_entityId: {
            entityType: parsed.entityType,
            entityId: parsed.entityId,
          },
        },
        update: {
          costCentreId: parsed.costCentreId || null,
          cashBankAccountBookId: parsed.cashBankAccountBookId || null,
          settlementLedgerId: parsed.settlementLedgerId || null,
          payoutLedgerId: parsed.payoutLedgerId || null,
          rentIncomeLedgerId: parsed.rentIncomeLedgerId || null,
          isInternalEntity: parsed.isInternalEntity,
          isActive: parsed.isActive,
        },
        create: {
          organizationId: orgId,
          entityType: parsed.entityType,
          entityId: parsed.entityId,
          costCentreId: parsed.costCentreId || null,
          cashBankAccountBookId: parsed.cashBankAccountBookId || null,
          settlementLedgerId: parsed.settlementLedgerId || null,
          payoutLedgerId: parsed.payoutLedgerId || null,
          rentIncomeLedgerId: parsed.rentIncomeLedgerId || null,
          isInternalEntity: parsed.isInternalEntity,
          isActive: parsed.isActive,
        },
      });
      await writeAuditLog({
        ctx,
        collegeId: parsed.entityType === "COLLEGE" ? parsed.entityId : null,
        module: "ACCOUNTING_MASTER",
        action: "SAVE_ENTITY_ACCOUNTING_MAPPING",
        entityType: "AccountingEntityMapping",
        entityId: saved.id,
        newValue: {
          entityType: parsed.entityType,
          entityId: parsed.entityId,
          isInternalEntity: parsed.isInternalEntity,
        },
        ipAddress,
      });
      return NextResponse.json({ data: saved });
    }

    if (parsed.action === "AUTO_CREATE_COST_CENTRE") {
      if (parsed.entityType !== "COLLEGE") {
        return NextResponse.json({ error: "Cost Centre auto-create applies to Colleges." }, { status: 400 });
      }
      const college = await db.college.findUnique({
        where: { id: parsed.entityId },
        select: { id: true, code: true, name: true, organizationId: true },
      });
      if (!college) return NextResponse.json({ error: "College not found" }, { status: 404 });

      const cc = await db.costCentre.upsert({
        where: { code: `COL-${college.code}` },
        update: { isActive: true },
        create: {
          organizationId: college.organizationId ?? orgId,
          collegeId: college.id,
          code: `COL-${college.code}`,
          name: `${college.name} (${college.code})`,
          centreType: "COLLEGE",
          isActive: true,
        },
      });
      await db.accountingEntityMapping.upsert({
        where: { entityType_entityId: { entityType: "COLLEGE", entityId: college.id } },
        update: { costCentreId: cc.id },
        create: {
          organizationId: college.organizationId ?? orgId,
          entityType: "COLLEGE",
          entityId: college.id,
          costCentreId: cc.id,
        },
      });
      return NextResponse.json({ data: cc });
    }

    // AUTO_CREATE_SUB_LEDGER
    if (parsed.entityType === "COLLEGE") {
      const college = await db.college.findUnique({
        where: { id: parsed.entityId },
        select: { id: true, code: true, name: true, organizationId: true },
      });
      if (!college) return NextResponse.json({ error: "College not found" }, { status: 404 });
      const expenseGroup = await db.chartOfAccount.findFirst({ where: { code: "4000" }, select: { id: true } });
      const ledgerCode = `4020-${college.code.slice(0, 12).toUpperCase()}`;
      const ledger = await db.chartOfAccount.upsert({
        where: { code: ledgerCode },
        update: { isActive: true },
        create: {
          organizationId: college.organizationId ?? orgId,
          parentAccountId: expenseGroup?.id ?? null,
          collegeId: college.id,
          code: ledgerCode,
          name: `College Payout — ${college.name}`,
          group: "EXPENSE",
          accountType: "LEDGER",
          allowManualPosting: true,
          isSystem: false,
          isActive: true,
        },
      });
      await db.accountingEntityMapping.upsert({
        where: { entityType_entityId: { entityType: "COLLEGE", entityId: college.id } },
        update: { payoutLedgerId: ledger.id },
        create: {
          organizationId: college.organizationId ?? orgId,
          entityType: "COLLEGE",
          entityId: college.id,
          payoutLedgerId: ledger.id,
        },
      });
      return NextResponse.json({ data: ledger });
    }

    const agent = await db.agentProfile.findUnique({
      where: { id: parsed.entityId },
      select: { id: true, agentCode: true, agencyName: true, organizationId: true },
    });
    if (!agent) return NextResponse.json({ error: "Agent not found" }, { status: 404 });
    const liabGroup = await db.chartOfAccount.findFirst({ where: { code: "2000" }, select: { id: true } });
    const ledgerCode = `2030-${agent.agentCode.replace(/[^A-Za-z0-9]/g, "").slice(0, 12).toUpperCase()}`;
    const ledger = await db.chartOfAccount.upsert({
      where: { code: ledgerCode },
      update: { isActive: true },
      create: {
        organizationId: agent.organizationId ?? orgId,
        parentAccountId: liabGroup?.id ?? null,
        code: ledgerCode,
        name: `Agent Settlement (L2) — ${agent.agencyName}`,
        group: "LIABILITY",
        accountType: "LEDGER",
        allowManualPosting: true,
        isSystem: false,
        isActive: true,
      },
    });
    await db.accountingEntityMapping.upsert({
      where: { entityType_entityId: { entityType: "AGENT", entityId: agent.id } },
      update: { settlementLedgerId: ledger.id },
      create: {
        organizationId: agent.organizationId ?? orgId,
        entityType: "AGENT",
        entityId: agent.id,
        settlementLedgerId: ledger.id,
      },
    });
    return NextResponse.json({ data: ledger });
  } catch (err) {
    console.error("[POST /api/v1/accounting-master/entity-mappings] Error:", err);
    return handleApiError(err);
  }
}

export const PATCH = POST;
