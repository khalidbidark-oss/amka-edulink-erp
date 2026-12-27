import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { ensureAgents2026Schema } from "@/lib/agents-schema-bootstrap";
import { generateAgentPayoutSlipPdf } from "@/lib/pdf/agent-payout-slip";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth();
    await ensureAgents2026Schema();

    const { id } = await context.params;
    const payout = await db.agentPayout.findUnique({
      where: { id },
      include: {
        agent: {
          include: {
            user: { select: { fullName: true, phone: true, email: true } },
          },
        },
        sourceAccount: { select: { name: true } },
      },
    });

    if (!payout) {
      return NextResponse.json({ error: "Payout voucher not found." }, { status: 404 });
    }

    // Strict ownership check for AGENT role
    if (ctx.role === "AGENT") {
      if (!ctx.agentProfileId || payout.agentId !== ctx.agentProfileId) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    } else if (
      String(ctx.role).toUpperCase() !== "SUPER_ADMIN" &&
      !hasPermission(ctx.role, "commissions:read")
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const rawItems = Array.isArray(payout.commissionIdsJson)
      ? (payout.commissionIdsJson as Array<{
          commissionId?: string;
          studentName?: string;
          enrollmentNo?: string;
          amount?: number;
        }>)
      : [];

    const commIds = rawItems.map((i) => i.commissionId).filter(Boolean) as string[];
    const commMap = new Map<string, { courseName: string; collegeCode: string }>();
    if (commIds.length > 0) {
      const comms = await db.agentCommission.findMany({
        where: { id: { in: commIds } },
        select: {
          id: true,
          course: { select: { name: true } },
          college: { select: { code: true } },
        },
      });
      for (const c of comms) {
        commMap.set(c.id, { courseName: c.course.name, collegeCode: c.college.code });
      }
    }

    const pdf = await generateAgentPayoutSlipPdf({
      payoutVoucherNo: payout.payoutVoucherNo,
      payoutDate: payout.payoutDate,
      status: payout.status,
      agencyName: payout.agent.agencyName,
      agentName: payout.agent.user.fullName,
      agentCode: payout.agent.agentCode,
      phone: payout.agent.whatsappPhone || payout.agent.user.phone,
      email: payout.agent.user.email,
      bankName: payout.agent.bankName,
      accountHolderName: payout.agent.accountHolderName,
      bankAccountNo: payout.agent.bankAccountMasked || payout.agent.bankAccountNo,
      ifscCode: payout.agent.ifscCode,
      upiId: payout.agent.upiId,
      panNumber: payout.agent.panMasked || payout.agent.panNumber,
      sourceAccountName: payout.sourceAccount.name,
      paymentMode: payout.paymentMode,
      referenceUtr: payout.referenceUtr,
      grossAmount: Number(payout.grossAmount),
      tdsAmount: Number(payout.tdsAmount),
      netPaidAmount: Number(payout.netPaidAmount),
      remarks: payout.remarks,
      paidByName: payout.paidBy,
      items: rawItems.map((item) => {
        const meta = item.commissionId ? commMap.get(item.commissionId) : undefined;
        return {
          studentName: item.studentName || "Student",
          enrollmentNo: item.enrollmentNo || "—",
          courseName: meta?.courseName || "—",
          collegeCode: meta?.collegeCode || "—",
          amountSettled: Number(item.amount || 0),
        };
      }),
    });

    return new NextResponse(new Uint8Array(pdf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${payout.payoutVoucherNo}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("[Agent Payout Slip PDF]", err);
    return NextResponse.json({ error: "Could not generate payout slip PDF." }, { status: 500 });
  }
}
