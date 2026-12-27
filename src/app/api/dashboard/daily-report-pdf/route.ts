import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { loadDashboardSummary } from "@/lib/dashboard-data";
import { generateDailySummaryPdf } from "@/lib/pdf/daily-summary";
import { loadCustomLogoBufferForPdf } from "@/lib/pdf/receipt-data";
import { ROLE_LABELS } from "@/lib/rbac";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    const role = String(ctx.role).toUpperCase();
    const isSuperAdmin = role === "SUPER_ADMIN";
    const isAccountant = role === "ACCOUNTANT";

    if (!isSuperAdmin && !isAccountant) {
      return NextResponse.json(
        { error: "Forbidden: Only Super Admin and Accountant can download daily summary PDFs." },
        { status: 403 }
      );
    }

    const sp = req.nextUrl.searchParams;
    const summary = await loadDashboardSummary(ctx, {
      collegeId: sp.get("collegeId"),
      sessionId: sp.get("sessionId"),
      period: "TODAY",
      date: sp.get("date"),
    });

    if (!("kpis" in summary)) {
      return NextResponse.json({ error: "Summary unavailable for this role" }, { status: 403 });
    }

    const logoSetting = await db.siteSetting
      .findUnique({ where: { key: "custom_logo" } })
      .catch(() => null);
    const customLogoBuffer = await loadCustomLogoBufferForPdf(
      logoSetting
        ? {
            driver: logoSetting.driver || "blob",
            storageKey: logoSetting.value,
            mimeType: logoSetting.mimeType || "image/png",
          }
        : null
    );

    const mb = summary.kpis.todayModeBreakdown as Record<string, number>;
    const pdfBuffer = await generateDailySummaryPdf({
      reportTitle: isAccountant
        ? "Daily Collection Summary Report"
        : "Daily Executive Summary Report",
      isFinanceOnly: isAccountant,
      reportDateKey: summary.reportDate,
      scopeLabel: summary.scope.collegeName,
      sessionLabel: summary.scope.sessionLabel,
      generatedByName: ctx.fullName,
      generatedByRole: ROLE_LABELS[ctx.role] ?? ctx.role,
      customLogoBuffer,
      finance: {
        todayCollection: summary.kpis.todayCollection,
        todayReceiptsCount: summary.kpis.todayReceiptsCount,
        monthToDateCollection: summary.kpis.monthToDateCollection,
        totalPendingDues: summary.kpis.totalPendingDues,
        modeSplit: {
          CASH: Number(mb.CASH ?? 0),
          UPI: Number(mb.UPI ?? 0),
          BANK_TRANSFER: Number(mb.BANK_TRANSFER ?? 0),
          CHEQUE: Number(mb.CHEQUE ?? 0),
          CARD: Number(mb.CARD ?? 0),
          RAZORPAY: Number(mb.RAZORPAY ?? 0),
        },
      },
      admissions: isAccountant
        ? undefined
        : {
            newLeadsToday: summary.dailyActivity.newLeadsToday,
            websiteRegistrationsToday: summary.dailyActivity.websiteRegistrationsToday,
            confirmedAdmissionsToday: summary.dailyActivity.confirmedAdmissionsToday,
            pendingApprovalsTotal: summary.kpis.pendingApprovalsTotal,
            pendingDocsCount: summary.alerts.pendingDocsCount,
          },
      attendance: isAccountant
        ? undefined
        : {
            studentPresent: summary.kpis.todayStudentAttendance.present,
            studentMarked: summary.kpis.todayStudentAttendance.marked,
            studentPercent: summary.kpis.todayStudentAttendance.percent,
            staffPresent: summary.kpis.todayStaffAttendance.present,
            staffLate: summary.kpis.todayStaffAttendance.late,
            staffAbsent: summary.kpis.todayStaffAttendance.absent,
            staffLeave: summary.kpis.todayStaffAttendance.leave,
            staffHalfDay: summary.kpis.todayStaffAttendance.halfDay,
            manualToday: summary.alerts.biometricStatus.manualToday,
            biometricToday: summary.alerts.biometricStatus.biometricToday,
            lowAttendanceCount: summary.alerts.lowAttendanceCount,
          },
      colleges: summary.collegePerformance.map((c) => ({
        name: c.name,
        code: c.code,
        studentsCount: c.studentsCount,
        todayCollected: c.todayCollected,
        pendingDues: c.pendingDues,
        todayStudentPct: c.todayStudentPct,
      })),
    });

    const prefix = isAccountant ? "AMKA_Daily_Collection" : "AMKA_Daily_Executive_Summary";
    return new NextResponse(new Uint8Array(pdfBuffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${prefix}_${summary.reportDate}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
