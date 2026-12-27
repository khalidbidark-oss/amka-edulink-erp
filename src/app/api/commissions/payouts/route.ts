import { NextRequest, NextResponse } from "next/server";
import { LedgerDirection, VoucherType } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { ensureAgents2026Schema } from "@/lib/agents-schema-bootstrap";
import {
  computeLiveBookBalance,
  ensureAgentCommissionChartAccounts,
  generateNextJournalVoucherNo,
  generateNextPayoutVoucherNo,
  round2,
} from "@/lib/agent-commission-engine";
import { getIstDateKey } from "@/lib/ist-date";

export const dynamic = "force-dynamic";

const payoutCreateSchema = z.object({
  agentId: z.string().trim().min(1, "Please select an agent"),
  sourceAccountId: z.string().trim().min(1, "Please select a source Cash/Bank account"),
  paymentMode: z.enum(["BANK_TRANSFER", "UPI", "CASH", "CHEQUE"]),
  referenceUtr: z.string().trim().max(100).optional().or(z.literal("")),
  payoutDate: z.string().trim().optional(),
  tdsAmount: z.coerce.number().min(0).max(5000000).optional().default(0),
  remarks: z.string().trim().max(400).optional().or(z.literal("")),
  items: z
    .array(
      z.object({
        commissionId: z.string().trim().min(1),
        amount: z.coerce.number().positive(),
      })
    )
    .min(1, "Select at least one payable student commission to settle"),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("commissions:read");
    if (ctx.role === "AGENT") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    await ensureAgents2026Schema();

    const sp = req.nextUrl.searchParams;
    const agentId = sp.get("agentId")?.trim() || null;
    const status = sp.get("status")?.trim() || null;

    const payouts = await db.agentPayout.findMany({
      where: {
        ...(agentId ? { agentId } : {}),
        ...(status && status !== "ALL" ? { status } : {}),
      },
      orderBy: [{ payoutDate: "desc" }, { createdAt: "desc" }],
      include: {
        agent: {
          select: {
            id: true,
            agentCode: true,
            agencyName: true,
            bankName: true,
            bankAccountNo: true,
            ifscCode: true,
            upiId: true,
            user: { select: { fullName: true, phone: true } },
          },
        },
        sourceAccount: { select: { id: true, name: true, bookType: true } },
        journalVoucher: { select: { id: true, voucherNo: true } },
      },
    });

    return NextResponse.json(
      {
        data: payouts.map((p) => ({
          ...p,
          payoutDate: p.payoutDate.toISOString().slice(0, 10),
          grossAmount: Number(p.grossAmount),
          tdsAmount: Number(p.tdsAmount),
          netPaidAmount: Number(p.netPaidAmount),
        })),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("commissions:payout");
    await ensureAgents2026Schema();

    const body = await req.json();
    const parsed = payoutCreateSchema.parse(body);

    const dateKey =
      parsed.payoutDate && /^\d{4}-\d{2}-\d{2}$/.test(parsed.payoutDate)
        ? parsed.payoutDate
        : getIstDateKey();
    const payoutDate = new Date(`${dateKey}T00:00:00.000Z`);

    // Deduplicate commission IDs
    const settleMap = new Map<string, number>();
    for (const item of parsed.items) {
      settleMap.set(item.commissionId, round2((settleMap.get(item.commissionId) ?? 0) + item.amount));
    }
    const commissionIds = Array.from(settleMap.keys());

    const result = await db.$transaction(
      async (tx) => {
        const [agent, accountBook, commissions] = await Promise.all([
          tx.agentProfile.findUnique({
            where: { id: parsed.agentId },
            include: { user: { select: { fullName: true, phone: true, email: true } } },
          }),
          tx.accountBook.findUnique({
            where: { id: parsed.sourceAccountId },
            include: { transactions: { select: { direction: true, amount: true } } },
          }),
          tx.agentCommission.findMany({
            where: { id: { in: commissionIds }, agentId: parsed.agentId },
            include: {
              student: { select: { fullName: true, enrollmentNo: true } },
            },
          }),
        ]);

        if (!agent) {
          throw Object.assign(new Error("Agent not found."), { status: 404 });
        }
        if (!accountBook || !accountBook.isActive) {
          throw Object.assign(new Error("Selected Cash/Bank account not found."), { status: 404 });
        }
        if (commissions.length !== commissionIds.length) {
          throw Object.assign(
            new Error("One or more selected commission entries do not belong to this agent."),
            { status: 400 }
          );
        }

        let grossAmount = 0;
        for (const c of commissions) {
          if (c.status !== "PAYABLE" && c.status !== "PARTIALLY_PAID") {
            throw Object.assign(
              new Error(`Commission for ${c.student.fullName} is ${c.status} and cannot be paid.`),
              { status: 400 }
            );
          }
          const amt = settleMap.get(c.id) ?? 0;
          const bal = Number(c.balancePayableInr);
          if (amt <= 0 || amt > bal + 0.01) {
            throw Object.assign(
              new Error(
                `Settlement ₹${amt} exceeds balance ₹${bal} for ${c.student.fullName}.`
              ),
              { status: 400 }
            );
          }
          grossAmount += amt;
        }

        grossAmount = round2(grossAmount);
        const tdsAmount = round2(Math.min(grossAmount, parsed.tdsAmount || 0));
        const netPaidAmount = round2(Math.max(0, grossAmount - tdsAmount));

        const availableBalance = computeLiveBookBalance(
          Number(accountBook.openingBalance),
          accountBook.transactions
        );

        const [payoutVoucherNo, jvNo, chartAccounts] = await Promise.all([
          generateNextPayoutVoucherNo(tx),
          generateNextJournalVoucherNo(tx, "AGP"),
          ensureAgentCommissionChartAccounts(tx, accountBook.collegeId, accountBook.bookType),
        ]);

        const collegeIdForVoucher = commissions[0]?.collegeId ?? accountBook.collegeId;

        // 1. Create balanced Journal Voucher (Dr Commission Expense = Gross; Cr Bank/Cash = Net; Cr TDS Payable = TDS)
        const journalLines = [
          {
            accountId: chartAccounts.expenseAcc.id,
            debit: grossAmount,
            credit: 0,
            lineNote: `Agent Commission — ${agent.agencyName} (${agent.agentCode})`,
          },
          {
            accountId: chartAccounts.assetAcc.id,
            debit: 0,
            credit: netPaidAmount,
            lineNote: `Paid via ${accountBook.name} [${parsed.paymentMode}]${parsed.referenceUtr ? ` Ref: ${parsed.referenceUtr}` : ""}`,
          },
          ...(tdsAmount > 0
            ? [
                {
                  accountId: chartAccounts.tdsAcc.id,
                  debit: 0,
                  credit: tdsAmount,
                  lineNote: `TDS deducted on ${payoutVoucherNo}`,
                },
              ]
            : []),
        ];

        const journalVoucher = await tx.journalVoucher.create({
          data: {
            voucherNo: jvNo,
            collegeId: collegeIdForVoucher,
            voucherType: VoucherType.PAYMENT,
            voucherDate: payoutDate,
            narration: `Agent Commission Payout ${payoutVoucherNo} — ${agent.agencyName} (${agent.agentCode}) · ${parsed.paymentMode}${parsed.referenceUtr ? ` · Ref: ${parsed.referenceUtr}` : ""}`,
            referenceType: "AGENT_PAYOUT",
            referenceId: payoutVoucherNo,
            totalDebit: grossAmount,
            totalCredit: round2(netPaidAmount + tdsAmount),
            isVerified: true,
            createdById: ctx.userId,
            lines: { create: journalLines },
          },
        });

        // 2. Debit selected AccountBook in LedgerTransaction so live Cash/Bank balance updates immediately
        const ledgerTxn = await tx.ledgerTransaction.create({
          data: {
            collegeId: accountBook.collegeId,
            accountBookId: accountBook.id,
            direction: LedgerDirection.PAYOUT,
            amount: netPaidAmount,
            referenceType: "AGENT_PAYOUT",
            referenceId: payoutVoucherNo,
            description: `Agent Payout ${payoutVoucherNo} — ${agent.agencyName} (${agent.agentCode}) [${parsed.paymentMode}]${parsed.referenceUtr ? ` Ref: ${parsed.referenceUtr}` : ""}`,
            txnDate: payoutDate,
            createdById: ctx.userId,
          },
        });

        // 3. Create AgentPayout voucher
        const settledItemsJson = commissions.map((c) => ({
          commissionId: c.id,
          studentId: c.studentId,
          studentName: c.student.fullName,
          enrollmentNo: c.student.enrollmentNo,
          amount: settleMap.get(c.id) ?? 0,
        }));

        const payout = await tx.agentPayout.create({
          data: {
            payoutVoucherNo,
            agentId: agent.id,
            collegeId: collegeIdForVoucher,
            payoutDate,
            sourceAccountId: accountBook.id,
            paymentMode: parsed.paymentMode,
            referenceUtr: parsed.referenceUtr || null,
            grossAmount,
            tdsAmount,
            netPaidAmount,
            commissionIdsJson: settledItemsJson,
            journalVoucherId: journalVoucher.id,
            ledgerTransactionId: ledgerTxn.id,
            status: "POSTED",
            remarks: parsed.remarks || null,
            paidBy: ctx.fullName,
          },
        });

        // 4. Update each settled AgentCommission record
        for (const c of commissions) {
          const amt = settleMap.get(c.id) ?? 0;
          const newPaid = round2(Number(c.paidAmountInr) + amt);
          const newBal = Math.max(0, round2(Number(c.netPayableInr) - newPaid));
          const newStatus = newBal <= 0.01 ? "PAID" : "PARTIALLY_PAID";
          await tx.agentCommission.update({
            where: { id: c.id },
            data: {
              paidAmountInr: newPaid,
              balancePayableInr: newBal,
              status: newStatus,
            },
          });
        }

        return {
          payout,
          agent,
          availableBalanceAfter: round2(availableBalance - netPaidAmount),
          journalVoucherNo: journalVoucher.voucherNo,
        };
      },
      { maxWait: 10000, timeout: 25000 }
    );

    await writeAuditLog({
      ctx,
      collegeId: result.payout.collegeId,
      module: "COMMISSIONS",
      action: "DISBURSE_AGENT_PAYOUT",
      entityType: "AgentPayout",
      entityId: result.payout.id,
      newValue: {
        payoutVoucherNo: result.payout.payoutVoucherNo,
        agentCode: result.agent.agentCode,
        agencyName: result.agent.agencyName,
        grossAmount: Number(result.payout.grossAmount),
        tdsAmount: Number(result.payout.tdsAmount),
        netPaidAmount: Number(result.payout.netPaidAmount),
        paymentMode: result.payout.paymentMode,
        referenceUtr: result.payout.referenceUtr,
        journalVoucherNo: result.journalVoucherNo,
      },
      ipAddress: await getRequestIp(),
    });

    const whatsappMessage = `AMKA EduLink — Commission Payout Confirmation\nVoucher No: ${result.payout.payoutVoucherNo}\nAgent: ${result.agent.agencyName} (${result.agent.agentCode})\nNet Paid: ₹${Number(result.payout.netPaidAmount).toLocaleString("en-IN")}\nMode: ${result.payout.paymentMode.replace(/_/g, " ")}${result.payout.referenceUtr ? `\nRef/UTR: ${result.payout.referenceUtr}` : ""}\nThank you for partnering with AMKA EduLink!`;

    return NextResponse.json(
      {
        data: {
          ...result.payout,
          payoutDate: result.payout.payoutDate.toISOString().slice(0, 10),
          grossAmount: Number(result.payout.grossAmount),
          tdsAmount: Number(result.payout.tdsAmount),
          netPaidAmount: Number(result.payout.netPaidAmount),
          journalVoucherNo: result.journalVoucherNo,
          availableBalanceAfter: result.availableBalanceAfter,
          pdfUrl: `/api/pdf/agent-payouts/${result.payout.id}`,
          whatsappPhone: result.agent.whatsappPhone || result.agent.user.phone || "",
          whatsappMessage,
        },
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    if (err && typeof err === "object" && "status" in err && typeof err.status === "number") {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Payout failed" },
        { status: err.status }
      );
    }
    return handleApiError(err);
  }
}
