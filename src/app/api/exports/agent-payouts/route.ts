import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { ensureAgents2026Schema } from "@/lib/agents-schema-bootstrap";
import { round2 } from "@/lib/agent-commission-engine";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("commissions:read");
    if (ctx.role === "AGENT") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    await ensureAgents2026Schema();

    const mode = req.nextUrl.searchParams.get("mode") || "register";
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "AMKA EduLink ERP";
    workbook.created = new Date();

    if (mode === "bank-bulk") {
      const sheet = workbook.addWorksheet("Bulk NEFT IMPS Payable");
      sheet.columns = [
        { header: "Agent Code", key: "agentCode", width: 14 },
        { header: "Agency Name", key: "agencyName", width: 26 },
        { header: "Beneficiary / Account Holder", key: "holder", width: 26 },
        { header: "Bank Name", key: "bankName", width: 22 },
        { header: "Account No.", key: "accountNo", width: 22 },
        { header: "IFSC Code", key: "ifsc", width: 15 },
        { header: "UPI ID", key: "upi", width: 22 },
        { header: "PAN", key: "pan", width: 15 },
        { header: "Payable Students", key: "count", width: 16 },
        { header: "Net Payable Amount (INR)", key: "amount", width: 22 },
      ];
      sheet.getRow(1).font = { bold: true };

      const payable = await db.agentCommission.findMany({
        where: { status: { in: ["PAYABLE", "PARTIALLY_PAID"] } },
        include: {
          agent: { include: { user: { select: { fullName: true } } } },
        },
      });

      const byAgent = new Map<string, { agent: (typeof payable)[number]["agent"]; count: number; total: number }>();
      for (const row of payable) {
        const cur = byAgent.get(row.agentId) ?? { agent: row.agent, count: 0, total: 0 };
        cur.count += 1;
        cur.total = round2(cur.total + Number(row.balancePayableInr));
        byAgent.set(row.agentId, cur);
      }

      for (const entry of byAgent.values()) {
        if (entry.total <= 0) continue;
        sheet.addRow({
          agentCode: entry.agent.agentCode,
          agencyName: entry.agent.agencyName,
          holder: entry.agent.accountHolderName || entry.agent.user.fullName,
          bankName: entry.agent.bankName || "",
          accountNo: entry.agent.bankAccountNo || "",
          ifsc: entry.agent.ifscCode || "",
          upi: entry.agent.upiId || "",
          pan: entry.agent.panNumber || "",
          count: entry.count,
          amount: entry.total,
        });
      }

      const buf = await workbook.xlsx.writeBuffer();
      return new NextResponse(Buffer.from(buf), {
        status: 200,
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="AMKA_Agent_Bank_Bulk_Payout.xlsx"`,
          "Cache-Control": "no-store",
        },
      });
    }

    const sheet = workbook.addWorksheet("Agent Payout Register");
    sheet.columns = [
      { header: "Voucher No", key: "voucherNo", width: 18 },
      { header: "Date", key: "date", width: 14 },
      { header: "Agent Code", key: "agentCode", width: 14 },
      { header: "Agency Name", key: "agencyName", width: 26 },
      { header: "Source Account", key: "sourceAccount", width: 22 },
      { header: "Mode", key: "mode", width: 16 },
      { header: "UTR / Reference", key: "utr", width: 22 },
      { header: "Gross (INR)", key: "gross", width: 15 },
      { header: "TDS (INR)", key: "tds", width: 13 },
      { header: "Net Paid (INR)", key: "net", width: 15 },
      { header: "Status", key: "status", width: 13 },
      { header: "Processed By", key: "paidBy", width: 20 },
    ];
    sheet.getRow(1).font = { bold: true };

    const payouts = await db.agentPayout.findMany({
      orderBy: [{ payoutDate: "desc" }, { createdAt: "desc" }],
      include: {
        agent: { select: { agentCode: true, agencyName: true } },
        sourceAccount: { select: { name: true } },
      },
    });

    for (const p of payouts) {
      sheet.addRow({
        voucherNo: p.payoutVoucherNo,
        date: p.payoutDate.toISOString().slice(0, 10),
        agentCode: p.agent.agentCode,
        agencyName: p.agent.agencyName,
        sourceAccount: p.sourceAccount.name,
        mode: p.paymentMode,
        utr: p.referenceUtr || "",
        gross: Number(p.grossAmount),
        tds: Number(p.tdsAmount),
        net: Number(p.netPaidAmount),
        status: p.status,
        paidBy: p.paidBy,
      });
    }

    const buf = await workbook.xlsx.writeBuffer();
    return new NextResponse(Buffer.from(buf), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="AMKA_Agent_Payout_Register.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
