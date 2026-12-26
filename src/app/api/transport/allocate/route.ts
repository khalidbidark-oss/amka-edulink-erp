import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { transportAllocateSchema } from "@/lib/validators/phase6";
import { InstallmentStatus } from "@prisma/client";

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("hostel:manage");
    const body = await req.json();
    const parsed = transportAllocateSchema.parse(body);

    const [route, stop, student] = await Promise.all([
      db.transportRoute.findUnique({ where: { id: parsed.routeId } }),
      db.transportStop.findUnique({ where: { id: parsed.stopId } }),
      db.student.findUnique({ where: { id: parsed.studentId } }),
    ]);
    if (!route || !stop || !student) {
      return NextResponse.json({ error: "Route, stop, or student not found." }, { status: 404 });
    }
    assertCollegeAccess(ctx, student.collegeId);
    if (stop.routeId !== route.id) {
      return NextResponse.json({ error: "Selected stop does not belong to this route." }, { status: 400 });
    }
    if (route.collegeId !== null && student.collegeId !== route.collegeId) {
      return NextResponse.json(
        { error: "This transport route belongs to a different college than the selected student." },
        { status: 400 }
      );
    }

    const totalFee = Math.round(Number(stop.monthlyFee) * parsed.linkFeeMonths);

    const result = await db.$transaction(async (tx) => {
      const alloc = await tx.transportAllocation.create({
        data: {
          collegeId: student.collegeId,
          routeId: route.id,
          stopId: stop.id,
          studentId: student.id,
          startDate: new Date(parsed.startDate),
        },
      });
      await tx.studentFeeAssignment.create({
        data: {
          collegeId: student.collegeId,
          studentId: student.id,
          title: `Transport Fee — ${route.routeName} / ${stop.stopName} (${parsed.linkFeeMonths} mo)`,
          grossAmount: totalFee,
          discountAmount: 0,
          netAmount: totalFee,
          installments: {
            create: {
              collegeId: student.collegeId,
              installmentNo: 1,
              label: "Transport Fee Installment",
              dueDate: new Date(parsed.startDate),
              amountDue: totalFee,
              status: InstallmentStatus.PENDING,
            },
          },
        },
      });
      return alloc;
    });

    await writeAuditLog({
      ctx,
      collegeId: student.collegeId,
      module: "TRANSPORT",
      action: "ALLOCATE_TRANSPORT_WITH_FEE",
      entityType: "TransportAllocation",
      entityId: result.id,
      newValue: { route: route.routeName, stop: stop.stopName, linkedFeeAmount: totalFee, commonRoute: route.collegeId === null },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: result, linkedFeeAmount: totalFee }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
