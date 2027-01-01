import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { resolveAccountingReportContext } from "@/lib/accounting-reports-auth";
import {
  getAccountRegisters,
  getAccountingDashboard,
  getBalanceSheet,
  getCashFlowStatement,
  getGeneralLedger,
  getInstitutionBreakdown,
  getProfitAndLoss,
  getStudentFeeOutstandingAging,
  getTrialBalance,
} from "@/lib/accounting-reports";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const resolved = await resolveAccountingReportContext(req);
    if ("error" in resolved) return resolved.error;

    const { filter, reportType } = resolved;

    let data: unknown;
    switch (reportType) {
      case "trial-balance":
        data = await getTrialBalance(filter);
        break;
      case "pnl":
      case "profit-and-loss":
        data = await getProfitAndLoss(filter);
        break;
      case "balance-sheet":
        data = await getBalanceSheet(filter);
        break;
      case "cash-flow":
        data = await getCashFlowStatement(filter);
        break;
      case "general-ledger":
        data = await getGeneralLedger(filter);
        break;
      case "registers":
        data = await getAccountRegisters(filter);
        break;
      case "student-aging":
        data = await getStudentFeeOutstandingAging(filter);
        break;
      case "college-breakdown":
        data = await getInstitutionBreakdown(filter);
        break;
      case "dashboard":
      default:
        data = await getAccountingDashboard(filter);
        break;
    }

    return NextResponse.json(
      {
        type: reportType,
        data,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
