import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { getAccessibleCollegeIds } from "@/lib/tenant";
import { buildExcelBuffer } from "@/lib/excel";
import { getFeeSummaryMap } from "@/lib/hostel-transport-helpers";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("hostel:read");
    const requestedCollegeId = req.nextUrl.searchParams.get("collegeId")?.trim() || null;
    const allowed = getAccessibleCollegeIds(ctx);
    const collegeWhere =
      allowed === null
        ? requestedCollegeId
          ? { collegeId: requestedCollegeId }
          : {}
        : { collegeId: allowed[0] };

    const allocations = await db.transportAllocation.findMany({
      where: collegeWhere,
      orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
      include: {
        college: { select: { code: true } },
        student: { select: { fullName: true, enrollmentNo: true, phone: true } },
        route: { select: { routeName: true, vehicleNo: true, driverName: true, driverPhone: true, billingCycle: true } },
        stop: { select: { stopName: true, pickupTime: true, dropTime: true, monthlyFee: true } },
      },
    });

    const feeMap = await getFeeSummaryMap(allocations.map((a) => a.feeAssignmentId));

    const buffer = await buildExcelBuffer(
      "Transport Allocations",
      [
        { header: "Status", key: "status", width: 12 },
        { header: "Pass No", key: "passNo", width: 16 },
        { header: "Route", key: "route", width: 22 },
        { header: "Vehicle No", key: "vehicleNo", width: 15 },
        { header: "Driver", key: "driver", width: 20 },
        { header: "Driver Phone", key: "driverPhone", width: 15 },
        { header: "Stop", key: "stop", width: 20 },
        { header: "Pickup", key: "pickup", width: 12 },
        { header: "College", key: "college", width: 12 },
        { header: "Enrollment No", key: "enrollmentNo", width: 18 },
        { header: "Student", key: "student", width: 24 },
        { header: "Phone", key: "phone", width: 15 },
        { header: "Fee", key: "fee", width: 12 },
        { header: "Billing Cycle", key: "cycle", width: 12 },
        { header: "Paid", key: "paid", width: 12 },
        { header: "Balance Due", key: "pending", width: 12 },
      ],
      allocations.map((a) => {
        const fee = a.feeAssignmentId ? feeMap.get(a.feeAssignmentId) : undefined;
        return {
          status: a.isActive ? "ACTIVE" : "CANCELLED",
          passNo: a.passNo ?? "—",
          route: a.route.routeName,
          vehicleNo: a.route.vehicleNo,
          driver: a.route.driverName,
          driverPhone: a.route.driverPhone,
          stop: a.stop.stopName,
          pickup: a.stop.pickupTime ?? "—",
          college: a.college.code,
          enrollmentNo: a.student.enrollmentNo,
          student: a.student.fullName,
          phone: a.student.phone,
          fee: Number(a.feeAmount || a.stop.monthlyFee),
          cycle: a.route.billingCycle,
          paid: fee?.paidAmount ?? 0,
          pending: fee?.pendingAmount ?? 0,
        };
      })
    );

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="amka-edulink-transport-report.xlsx"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
