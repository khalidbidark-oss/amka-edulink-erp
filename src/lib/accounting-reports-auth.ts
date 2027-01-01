import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import type { AuthContext } from "@/lib/tenant";
import type { AccountingReportFilter } from "@/lib/accounting-reports";

const BLOCKED_PORTAL_ROLES = new Set(["AGENT", "STUDENT"]);
const ALLOWED_REPORT_ROLES = new Set(["SUPER_ADMIN", "ORG_ADMIN", "ACCOUNTANT", "ADMIN"]);

export async function resolveAccountingReportContext(req: NextRequest): Promise<
  | { error: NextResponse }
  | {
      ctx: AuthContext;
      filter: AccountingReportFilter & { accountId?: string | null; registerType?: "CASH" | "BANK" | "ALL" };
      reportType: string;
    }
> {
  const ctx = await requireAuth();
  const role = String(ctx.role).toUpperCase();

  if (BLOCKED_PORTAL_ROLES.has(role) || !ALLOWED_REPORT_ROLES.has(role)) {
    return {
      error: NextResponse.json(
        { error: "Forbidden: Accounting reports are restricted to authorized Finance & Admin roles." },
        { status: 403 }
      ),
    };
  }

  let organizationId = ctx.organizationId ?? null;
  if (!organizationId) {
    const primaryOrg = await db.organization.findFirst({
      where: { isPrimary: true },
      select: { id: true },
    });
    organizationId = primaryOrg?.id ?? "org_amka_primary";
  }

  const sp = req.nextUrl.searchParams;
  const requestedCollegeId = sp.get("collegeId")?.trim() || null;
  const isHqScope =
    role === "SUPER_ADMIN" ||
    role === "ORG_ADMIN" ||
    ctx.assignedCollegeIds.includes("ALL") ||
    (!ctx.collegeId && ctx.assignedCollegeIds.length === 0);

  let effectiveCollegeId: string | null = requestedCollegeId;

  if (!isHqScope) {
    const allowedIds = Array.from(
      new Set([
        ...(ctx.collegeId ? [ctx.collegeId] : []),
        ...ctx.assignedCollegeIds.filter((id) => id && id !== "ALL"),
      ])
    );

    if (!requestedCollegeId || requestedCollegeId === "CONSOLIDATED") {
      if (allowedIds.length > 1) {
        return {
          error: NextResponse.json(
            { error: "Forbidden: Consolidated organization view is restricted to HQ Finance / Admin." },
            { status: 403 }
          ),
        };
      }
      effectiveCollegeId = allowedIds[0] ?? "__NONE__";
    } else if (!allowedIds.includes(requestedCollegeId)) {
      return {
        error: NextResponse.json(
          { error: "Forbidden: Cross-college accounting report access denied." },
          { status: 403 }
        ),
      };
    }
  }

  const reportType = (sp.get("type") || "dashboard").trim().toLowerCase();
  const financialYearId = sp.get("financialYearId")?.trim() || null;
  const startDate = sp.get("startDate")?.trim() || null;
  const endDate = sp.get("endDate")?.trim() || null;
  const costCentreId = sp.get("costCentreId")?.trim() || null;
  const eliminateInterEntity = sp.get("eliminateInterEntity") === "true";
  const accountId = sp.get("accountId")?.trim() || null;
  const registerTypeRaw = (sp.get("registerType") || "ALL").toUpperCase();
  const registerType =
    registerTypeRaw === "CASH" || registerTypeRaw === "BANK" ? registerTypeRaw : "ALL";

  return {
    ctx,
    reportType,
    filter: {
      organizationId,
      collegeId: effectiveCollegeId,
      financialYearId,
      startDate,
      endDate,
      costCentreId,
      eliminateInterEntity,
      accountId,
      registerType,
    },
  };
}
