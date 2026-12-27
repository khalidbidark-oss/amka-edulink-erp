import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { getAccessibleCollegeIds } from "@/lib/tenant";
import { getFeeSummaryMap } from "@/lib/hostel-transport-helpers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("hostel:read");
    const allowed = getAccessibleCollegeIds(ctx);
    const collegeId = req.nextUrl.searchParams.get("collegeId")?.trim() || null;

    const allocWhere: Record<string, unknown> = { isActive: true };
    if (allowed === null) {
      if (collegeId) allocWhere.collegeId = collegeId;
    } else {
      allocWhere.collegeId = collegeId && allowed.includes(collegeId) ? collegeId : { in: allowed };
    }

    const [colleges, hostelAllocs, transportAllocs] = await Promise.all([
      db.college.findMany({
        where: { isActive: true, ...(collegeId ? { id: collegeId } : allowed !== null ? { id: { in: allowed } } : {}) },
        orderBy: { name: "asc" },
        select: { id: true, name: true, code: true },
      }),
      db.hostelAllocation.findMany({
        where: allocWhere,
        select: { collegeId: true, feeAssignmentId: true, feeAmount: true, messFee: true, cautionDepositAmount: true },
      }),
      db.transportAllocation.findMany({
        where: allocWhere,
        select: { collegeId: true, feeAssignmentId: true, feeAmount: true },
      }),
    ]);

    const feeIds = [
      ...hostelAllocs.map((a) => a.feeAssignmentId),
      ...transportAllocs.map((a) => a.feeAssignmentId),
    ];
    const feeMap = await getFeeSummaryMap(feeIds);

    const byCollege = colleges.map((c) => {
      const hRows = hostelAllocs.filter((a) => a.collegeId === c.id);
      const tRows = transportAllocs.filter((a) => a.collegeId === c.id);

      const hBilled = hRows.reduce((s, r) => {
        const f = r.feeAssignmentId ? feeMap.get(r.feeAssignmentId) : null;
        return s + (f ? f.netAmount : Number(r.feeAmount) + Number(r.messFee));
      }, 0);
      const hPaid = hRows.reduce((s, r) => {
        const f = r.feeAssignmentId ? feeMap.get(r.feeAssignmentId) : null;
        return s + (f ? f.paidAmount : 0);
      }, 0);
      const hPending = Math.max(0, hBilled - hPaid);

      const tBilled = tRows.reduce((s, r) => {
        const f = r.feeAssignmentId ? feeMap.get(r.feeAssignmentId) : null;
        return s + (f ? f.netAmount : Number(r.feeAmount));
      }, 0);
      const tPaid = tRows.reduce((s, r) => {
        const f = r.feeAssignmentId ? feeMap.get(r.feeAssignmentId) : null;
        return s + (f ? f.paidAmount : 0);
      }, 0);
      const tPending = Math.max(0, tBilled - tPaid);

      return {
        collegeId: c.id,
        collegeName: c.name,
        collegeCode: c.code,
        hostelStudents: hRows.length,
        hostelBilled: Math.round(hBilled),
        hostelPaid: Math.round(hPaid),
        hostelPending: Math.round(hPending),
        cautionDeposits: Math.round(hRows.reduce((s, r) => s + Number(r.cautionDepositAmount), 0)),
        busStudents: tRows.length,
        transportBilled: Math.round(tBilled),
        transportPaid: Math.round(tPaid),
        transportPending: Math.round(tPending),
      };
    });

    const totals = byCollege.reduce(
      (acc, r) => ({
        hostelStudents: acc.hostelStudents + r.hostelStudents,
        hostelBilled: acc.hostelBilled + r.hostelBilled,
        hostelPaid: acc.hostelPaid + r.hostelPaid,
        hostelPending: acc.hostelPending + r.hostelPending,
        cautionDeposits: acc.cautionDeposits + r.cautionDeposits,
        busStudents: acc.busStudents + r.busStudents,
        transportBilled: acc.transportBilled + r.transportBilled,
        transportPaid: acc.transportPaid + r.transportPaid,
        transportPending: acc.transportPending + r.transportPending,
      }),
      {
        hostelStudents: 0,
        hostelBilled: 0,
        hostelPaid: 0,
        hostelPending: 0,
        cautionDeposits: 0,
        busStudents: 0,
        transportBilled: 0,
        transportPaid: 0,
        transportPending: 0,
      }
    );

    return NextResponse.json({ byCollege, totals }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err);
  }
}
