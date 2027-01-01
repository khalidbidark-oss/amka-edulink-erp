import { NextRequest, NextResponse } from "next/server";
import { LedgerDirection } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import {
  ensureAmkaCollegePaymentChartAccounts,
  ensureThreeLedgerAgent2026Schema,
  generateNextAmkaCollegeVoucherNo,
  toNum,
} from "@/lib/agent-fixed-rates";
import { postJournalVoucherInTx } from "@/lib/accounting-engine";
import { getIstDateKey } from "@/lib/ist-date";

export const dynamic = "force-dynamic";

const createCollegePaymentSchema = z.object({
  collegeId: z.string().trim().min(1, "College is required"),
  studentId: z.string().trim().optional().nullable(),
  paymentDate: z.string().trim().optional(),
  amountInr: z.coerce.number().positive("Amount must be greater than 0"),
  paymentMode: z.enum(["CASH", "UPI", "BANK_TRANSFER", "CHEQUE"]),
  referenceUtr: z.string().trim().max(120).optional().nullable(),
  sourceAccountId: z.string().trim().min(1, "Source Cash/Bank account is required"),
  remarks: z.string().trim().max(500).optional().nullable(),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("agents:read");
    if (String(ctx.role).toUpperCase() === "AGENT") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    await ensureThreeLedgerAgent2026Schema();

    const { searchParams } = new URL(req.url);
    const collegeId = searchParams.get("collegeId")?.trim() || undefined;

    const [payments, colleges, students] = await Promise.all([
      db.amkaCollegePayment.findMany({
        where: { ...(collegeId ? { collegeId } : {}) },
        include: {
          college: { select: { id: true, name: true, code: true } },
          student: {
            select: {
              id: true,
              fullName: true,
              enrollmentNo: true,
              course: { select: { name: true } },
            },
          },
          agent: { select: { id: true, agentCode: true, agencyName: true } },
          sourceAccount: { select: { id: true, name: true, bookType: true } },
        },
        orderBy: [{ paymentDate: "desc" }, { createdAt: "desc" }],
      }),
      db.college.findMany({
        where: { isActive: true, isCentralIntake: false },
        select: { id: true, name: true, code: true },
        orderBy: { name: "asc" },
      }),
      db.student.findMany({
        where: {
          agentId: { not: null },
          ...(collegeId ? { collegeId } : {}),
        },
        select: {
          id: true,
          collegeId: true,
          agentId: true,
          fullName: true,
          enrollmentNo: true,
          lockedCollegeRateInr: true,
          course: { select: { name: true, masterCourseId: true } },
          agent: { select: { agentCode: true, agencyName: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const totalCollegePayable = students.reduce(
      (s, st) => s + toNum(st.lockedCollegeRateInr),
      0
    );
    const totalPaidToColleges = payments
      .filter((p) => p.status === "POSTED")
      .reduce((s, p) => s + toNum(p.amountInr), 0);

    return NextResponse.json(
      {
        kpis: {
          totalCollegePayable,
          totalPaidToColleges,
          pendingCollegeBalance: Math.max(0, totalCollegePayable - totalPaidToColleges),
        },
        payments: payments.map((p) => ({
          id: p.id,
          voucherNo: p.voucherNo,
          collegeId: p.collegeId,
          collegeName: p.college.name,
          collegeCode: p.college.code,
          studentId: p.studentId,
          studentName: p.student?.fullName ?? null,
          enrollmentNo: p.student?.enrollmentNo ?? null,
          courseName: p.student?.course?.name ?? null,
          agentLabel: p.agent ? `${p.agent.agencyName} (${p.agent.agentCode})` : null,
          paymentDate: p.paymentDate.toISOString().slice(0, 10),
          amountInr: toNum(p.amountInr),
          paymentMode: p.paymentMode,
          referenceUtr: p.referenceUtr,
          sourceAccountName: p.sourceAccount.name,
          remarks: p.remarks,
          status: p.status,
          recordedBy: p.recordedBy,
        })),
        colleges,
        students: students.map((s) => ({
          id: s.id,
          collegeId: s.collegeId,
          fullName: s.fullName,
          enrollmentNo: s.enrollmentNo,
          courseName: s.course.name,
          agentLabel: s.agent ? `${s.agent.agencyName} (${s.agent.agentCode})` : "",
          lockedCollegeRateInr: toNum(s.lockedCollegeRateInr),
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
    if (!["SUPER_ADMIN", "ACCOUNTANT", "COLLEGE_ADMIN"].includes(String(ctx.role).toUpperCase())) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    await ensureThreeLedgerAgent2026Schema();

    const parsed = createCollegePaymentSchema.parse(await req.json());
    const dateKey = parsed.paymentDate?.trim() || getIstDateKey();
    const paymentDate = new Date(`${dateKey}T00:00:00.000Z`);

    const [college, book, student] = await Promise.all([
      db.college.findUnique({ where: { id: parsed.collegeId }, select: { id: true, name: true, code: true } }),
      db.accountBook.findUnique({
        where: { id: parsed.sourceAccountId },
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

    if (!college) return NextResponse.json({ error: "Selected College not found." }, { status: 404 });
    if (!book || !book.isActive) return NextResponse.json({ error: "Selected Source Account not found." }, { status: 404 });

    const created = await db.$transaction(async (tx) => {
      const voucherNo = await generateNextAmkaCollegeVoucherNo(tx);
      const [{ expenseAcc, assetAcc }, bookCoa] = await Promise.all([
        ensureAmkaCollegePaymentChartAccounts(tx, college.id, book.bookType),
        tx.chartOfAccount.findFirst({ where: { accountBookId: book.id }, select: { id: true } }),
      ]);

      const narration = `AMKA -> College Payment to ${college.name} (${college.code})${
        student ? ` for ${student.fullName}` : " (General Settlement)"
      }${parsed.referenceUtr ? ` • UTR: ${parsed.referenceUtr}` : ""}`;

      const posted = await postJournalVoucherInTx(tx, {
        collegeId: college.id,
        voucherTypeCode: "PAYMENT",
        voucherDate: paymentDate,
        narration,
        referenceType: "AMKA_COLLEGE_PAYMENT",
        referenceId: voucherNo,
        isInterEntity: false, // External partner college payout is genuine HQ expense (never eliminated)
        isSystemAutoPost: true,
        createdById: ctx.userId,
        actorEmail: ctx.email,
        actorRole: ctx.role,
        lines: [
          { accountId: expenseAcc.id, debit: parsed.amountInr, credit: 0, lineNote: `College Payout ${voucherNo}` },
          { accountId: bookCoa?.id ?? assetAcc.id, debit: 0, credit: parsed.amountInr, lineNote: `Paid from ${book.name}` },
        ],
      });
      const jv = posted.voucher;

      await tx.ledgerTransaction.create({
        data: {
          collegeId: book.collegeId,
          accountBookId: book.id,
          direction: LedgerDirection.EXPENSE,
          amount: parsed.amountInr,
          voucherNo,
          voucherType: "PAYMENT",
          partyName: `${college.name} (${college.code})`,
          referenceType: "AMKA_COLLEGE_PAYMENT",
          referenceId: voucherNo,
          description: narration,
          txnDate: paymentDate,
          createdById: ctx.userId,
        },
      });

      return tx.amkaCollegePayment.create({
        data: {
          voucherNo,
          collegeId: college.id,
          studentId: student?.id ?? null,
          agentId: student?.agentId ?? null,
          masterCourseId: student?.course?.masterCourseId ?? null,
          paymentDate,
          amountInr: parsed.amountInr,
          paymentMode: parsed.paymentMode,
          referenceUtr: parsed.referenceUtr || null,
          sourceAccountId: book.id,
          journalVoucherId: jv.id,
          remarks: parsed.remarks || null,
          status: "POSTED",
          recordedBy: ctx.fullName || ctx.email,
        },
      });
    });

    await writeAuditLog({
      ctx,
      module: "agents",
      action: "RECORD_AMKA_COLLEGE_PAYMENT",
      entityType: "AmkaCollegePayment",
      entityId: created.id,
      ipAddress: await getRequestIp(),
      newValue: {
        voucherNo: created.voucherNo,
        collegeId: college.id,
        amountInr: parsed.amountInr,
      },
    });

    return NextResponse.json({ payment: created }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
