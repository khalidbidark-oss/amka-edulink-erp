import { NextRequest, NextResponse } from "next/server";
import { LedgerDirection, VoucherType } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { generateNextJournalVoucherNo } from "@/lib/agent-commission-engine";
import {
  ensureAgentAmkaPaymentChartAccounts,
  ensureAgentFixedRates2026Schema,
  generateNextAgentAmkaVoucherNo,
  toNum,
} from "@/lib/agent-fixed-rates";
import { getIstDateKey } from "@/lib/ist-date";

export const dynamic = "force-dynamic";

const createPaymentSchema = z.object({
  agentId: z.string().trim().min(1, "Agent is required"),
  studentId: z.string().trim().optional().nullable(),
  paymentDate: z.string().trim().optional(),
  amountInr: z.coerce.number().positive("Amount must be greater than 0"),
  paymentMode: z.enum(["CASH", "UPI", "BANK_TRANSFER", "CHEQUE"]),
  referenceUtr: z.string().trim().max(120).optional().nullable(),
  depositAccountId: z.string().trim().min(1, "Deposit Cash/Bank account is required"),
  remarks: z.string().trim().max(500).optional().nullable(),
});

export async function GET(req: NextRequest) {
  try {
    await requirePermission("agents:read");
    await ensureAgentFixedRates2026Schema();

    const { searchParams } = new URL(req.url);
    const agentId = searchParams.get("agentId")?.trim() || undefined;
    const sessionId = searchParams.get("sessionId")?.trim() || undefined;

    const where: Record<string, unknown> = {};
    if (agentId) where.agentId = agentId;

    const [payments, agents, students] = await Promise.all([
      db.agentAmkaPayment.findMany({
        where,
        include: {
          agent: {
            select: {
              id: true,
              agentCode: true,
              agencyName: true,
              user: { select: { fullName: true } },
            },
          },
          student: {
            select: {
              id: true,
              fullName: true,
              enrollmentNo: true,
              sessionId: true,
              course: { select: { name: true, code: true } },
              college: { select: { id: true, name: true } },
            },
          },
          depositAccount: { select: { id: true, name: true, bookType: true } },
        },
        orderBy: [{ paymentDate: "desc" }, { createdAt: "desc" }],
      }),
      db.agentProfile.findMany({
        select: {
          id: true,
          agentCode: true,
          agencyName: true,
          user: { select: { fullName: true } },
        },
        orderBy: { agentCode: "asc" },
      }),
      db.student.findMany({
        where: {
          agentId: agentId ? agentId : { not: null },
          ...(sessionId ? { sessionId } : {}),
        },
        select: {
          id: true,
          agentId: true,
          fullName: true,
          enrollmentNo: true,
          amkaFixedNetRate: true,
          agentQuotedStudentFee: true,
          sessionId: true,
          college: { select: { id: true, name: true } },
          course: { select: { name: true, masterCourseId: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const filteredPayments = sessionId
      ? payments.filter((p) => !p.student || p.student.sessionId === sessionId)
      : payments;

    const now = new Date();
    const monthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

    let totalPaidToAmka = 0;
    let paidThisMonth = 0;
    for (const p of filteredPayments) {
      if (p.status !== "POSTED") continue;
      const amt = toNum(p.amountInr);
      totalPaidToAmka += amt;
      if (p.paymentDate.toISOString().slice(0, 7) === monthPrefix) {
        paidThisMonth += amt;
      }
    }

    const totalFixedRatePayable = students.reduce(
      (sum, s) => sum + toNum(s.amkaFixedNetRate),
      0
    );

    return NextResponse.json(
      {
        kpis: {
          totalFixedRatePayable,
          totalPaidToAmka,
          netBalanceDueFromAgents: Math.max(0, totalFixedRatePayable - totalPaidToAmka),
          paidThisMonth,
        },
        payments: filteredPayments.map((p) => ({
          id: p.id,
          voucherNo: p.voucherNo,
          agentId: p.agentId,
          agentLabel: `${p.agent.agencyName} (${p.agent.agentCode})`,
          agentName: p.agent.user.fullName,
          studentId: p.studentId,
          studentName: p.student?.fullName ?? null,
          enrollmentNo: p.student?.enrollmentNo ?? null,
          courseName: p.student?.course?.name ?? null,
          collegeName: p.student?.college?.name ?? null,
          paymentDate: p.paymentDate.toISOString().slice(0, 10),
          amountInr: toNum(p.amountInr),
          paymentMode: p.paymentMode,
          referenceUtr: p.referenceUtr,
          depositAccountId: p.depositAccountId,
          depositAccountName: p.depositAccount.name,
          depositAccountType: p.depositAccount.bookType,
          journalVoucherId: p.journalVoucherId,
          remarks: p.remarks,
          status: p.status,
          recordedBy: p.recordedBy,
          createdAt: p.createdAt,
        })),
        agents: agents.map((a) => ({
          id: a.id,
          agentCode: a.agentCode,
          agencyName: a.agencyName,
          agentName: a.user.fullName,
        })),
        students: students.map((s) => ({
          id: s.id,
          agentId: s.agentId,
          fullName: s.fullName,
          enrollmentNo: s.enrollmentNo,
          collegeName: s.college.name,
          courseName: s.course.name,
          amkaFixedNetRate: toNum(s.amkaFixedNetRate),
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
    const ctx = await requirePermission("agents:manage");
    await ensureAgentFixedRates2026Schema();

    const parsed = createPaymentSchema.parse(await req.json());
    const dateKey = parsed.paymentDate?.trim() || getIstDateKey();
    const paymentDate = new Date(`${dateKey}T00:00:00.000Z`);

    const [agent, book, student] = await Promise.all([
      db.agentProfile.findUnique({
        where: { id: parsed.agentId },
        select: { id: true, agentCode: true, agencyName: true },
      }),
      db.accountBook.findUnique({
        where: { id: parsed.depositAccountId },
        select: { id: true, name: true, bookType: true, collegeId: true, isActive: true },
      }),
      parsed.studentId
        ? db.student.findUnique({
            where: { id: parsed.studentId },
            select: {
              id: true,
              fullName: true,
              collegeId: true,
              agentId: true,
              course: { select: { masterCourseId: true } },
            },
          })
        : Promise.resolve(null),
    ]);

    if (!agent) {
      return NextResponse.json({ error: "Selected Agent not found." }, { status: 404 });
    }
    if (!book || !book.isActive) {
      return NextResponse.json({ error: "Selected Deposit Account not found or inactive." }, { status: 404 });
    }
    if (parsed.studentId && !student) {
      return NextResponse.json({ error: "Selected Student not found." }, { status: 404 });
    }

    const result = await db.$transaction(async (tx) => {
      const voucherNo = await generateNextAgentAmkaVoucherNo(tx);
      const jvNo = await generateNextJournalVoucherNo(tx, "AGREC");
      const targetCollegeId = student?.collegeId ?? book.collegeId;

      const { incomeAcc, assetAcc } = await ensureAgentAmkaPaymentChartAccounts(
        tx,
        targetCollegeId,
        book.bookType
      );

      const narration = `Agent Fixed-Rate Receipt from ${agent.agencyName} (${agent.agentCode})${
        student ? ` for ${student.fullName}` : " (On-Account)"
      }${parsed.referenceUtr ? ` • Ref: ${parsed.referenceUtr}` : ""}`;

      const jv = await tx.journalVoucher.create({
        data: {
          voucherNo: jvNo,
          collegeId: targetCollegeId,
          voucherType: VoucherType.RECEIPT,
          voucherDate: paymentDate,
          narration,
          referenceType: "AGENT_AMKA_PAYMENT",
          referenceId: voucherNo,
          totalDebit: parsed.amountInr,
          totalCredit: parsed.amountInr,
          isVerified: true,
          createdById: ctx.userId,
          lines: {
            create: [
              {
                accountId: assetAcc.id,
                debit: parsed.amountInr,
                credit: 0,
                lineNote: `Deposited to ${book.name} (${parsed.paymentMode})`,
              },
              {
                accountId: incomeAcc.id,
                debit: 0,
                credit: parsed.amountInr,
                lineNote: `Agent Payment ${voucherNo}`,
              },
            ],
          },
        },
        select: { id: true },
      });

      await tx.ledgerTransaction.create({
        data: {
          collegeId: book.collegeId,
          accountBookId: book.id,
          direction: LedgerDirection.INCOME,
          amount: parsed.amountInr,
          voucherNo,
          voucherType: "RECEIPT",
          partyName: `${agent.agencyName} (${agent.agentCode})`,
          referenceType: "AGENT_AMKA_PAYMENT",
          referenceId: voucherNo,
          description: narration,
          txnDate: paymentDate,
          createdById: ctx.userId,
        },
      });

      const created = await tx.agentAmkaPayment.create({
        data: {
          voucherNo,
          agentId: agent.id,
          studentId: student?.id ?? null,
          collegeId: student?.collegeId ?? null,
          masterCourseId: student?.course?.masterCourseId ?? null,
          paymentDate,
          amountInr: parsed.amountInr,
          paymentMode: parsed.paymentMode,
          referenceUtr: parsed.referenceUtr || null,
          depositAccountId: book.id,
          journalVoucherId: jv.id,
          remarks: parsed.remarks || null,
          status: "POSTED",
          recordedBy: ctx.fullName || ctx.email,
        },
      });

      return created;
    });

    await writeAuditLog({
      ctx,
      module: "agents",
      action: "RECORD_AGENT_AMKA_PAYMENT",
      entityType: "AgentAmkaPayment",
      entityId: result.id,
      ipAddress: await getRequestIp(),
      newValue: {
        voucherNo: result.voucherNo,
        agentId: parsed.agentId,
        amountInr: parsed.amountInr,
        depositAccountId: parsed.depositAccountId,
      },
    });

    return NextResponse.json({ payment: result }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
