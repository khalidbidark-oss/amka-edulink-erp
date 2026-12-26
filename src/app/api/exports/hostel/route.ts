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

    const allocations = await db.hostelAllocation.findMany({
      where: collegeWhere,
      orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
      include: {
        college: { select: { code: true } },
        student: { select: { fullName: true, enrollmentNo: true, phone: true, gender: true } },
        room: { include: { hostel: { select: { name: true, type: true } } } },
      },
    });

    const feeMap = await getFeeSummaryMap(allocations.map((a) => a.feeAssignmentId));

    const buffer = await buildExcelBuffer(
      "Hostel Allocations",
      [
        { header: "Status", key: "status", width: 12 },
        { header: "Hostel", key: "hostel", width: 26 },
        { header: "Type", key: "type", width: 10 },
        { header: "Room No", key: "roomNo", width: 10 },
        { header: "Bed No", key: "bedNo", width: 8 },
        { header: "College", key: "college", width: 12 },
        { header: "Enrollment No", key: "enrollmentNo", width: 18 },
        { header: "Student", key: "student", width: 24 },
        { header: "Gender", key: "gender", width: 10 },
        { header: "Phone", key: "phone", width: 15 },
        { header: "Check-In", key: "startDate", width: 13 },
        { header: "Room Fee", key: "feeAmount", width: 12 },
        { header: "Billing Cycle", key: "cycle", width: 12 },
        { header: "Mess Fee", key: "messFee", width: 10 },
        { header: "Fee Paid", key: "paid", width: 12 },
        { header: "Balance Due", key: "pending", width: 12 },
        { header: "Remarks / Reason", key: "remarks", width: 28 },
      ],
      allocations.map((a) => {
        const fee = a.feeAssignmentId ? feeMap.get(a.feeAssignmentId) : undefined;
        return {
          status: a.isActive ? "ACTIVE" : "VACATED",
          hostel: a.room.hostel.name,
          type: a.room.hostel.type,
          roomNo: a.room.roomNo,
          bedNo: a.bedNo,
          college: a.college.code,
          enrollmentNo: a.student.enrollmentNo,
          student: a.student.fullName,
          gender: a.student.gender ?? "—",
          phone: a.student.phone,
          startDate: a.startDate.toISOString().slice(0, 10),
          feeAmount: Number(a.feeAmount || a.room.monthlyFee),
          cycle: a.room.billingCycle,
          messFee: Number(a.messFee),
          paid: fee?.paidAmount ?? 0,
          pending: fee?.pendingAmount ?? 0,
          remarks: a.isActive ? a.remarks ?? "" : a.vacateReason ?? "",
        };
      })
    );

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="amka-edulink-hostel-report.xlsx"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
