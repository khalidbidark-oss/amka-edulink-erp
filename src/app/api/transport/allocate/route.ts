import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { formatBillingCycleShort, transportAllocateSchema } from "@/lib/validators/phase6";
import { createFlexibleLinkedFee } from "@/lib/hostel-transport-helpers";

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("hostel:manage");
    const body = await req.json();
    const parsed = transportAllocateSchema.parse(body);

    const [route, stop, student, existingActive] = await Promise.all([
      db.transportRoute.findUnique({
        where: { id: parsed.routeId },
        include: {
          vehicle: true,
          _count: { select: { allocations: { where: { isActive: true } } } },
        },
      }),
      db.transportStop.findUnique({ where: { id: parsed.stopId } }),
      db.student.findUnique({ where: { id: parsed.studentId } }),
      db.transportAllocation.findFirst({
        where: { studentId: parsed.studentId, isActive: true },
        include: { route: true, stop: true },
      }),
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

    if (existingActive) {
      return NextResponse.json(
        {
          error: `${student.fullName} already has an active bus pass on ${existingActive.route.routeName} (${existingActive.stop.stopName}). Use "Switch Route" or cancel the current allocation first.`,
          existingAllocationId: existingActive.id,
        },
        { status: 409 }
      );
    }

    if (route.vehicle && route._count.allocations >= route.vehicle.seatingCapacity) {
      return NextResponse.json(
        {
          error: `Bus ${route.vehicle.vehicleNo} is full (${route._count.allocations}/${route.vehicle.seatingCapacity} seats occupied).`,
        },
        { status: 409 }
      );
    }

    const totalFee =
      parsed.customFeeAmount !== null && parsed.customFeeAmount !== undefined
        ? Math.round(parsed.customFeeAmount)
        : Math.round(Number(stop.monthlyFee) * parsed.linkFeeUnits);
    const cycleShort = formatBillingCycleShort(route.billingCycle);
    const year = new Date().getFullYear();
    const bpRegex = new RegExp(`^BP-${year}-(\\d+)$`);
    const existingPasses = await db.transportAllocation.findMany({
      where: { passNo: { startsWith: `BP-${year}-` } },
      select: { passNo: true },
    });
    let maxSeq = 0;
    for (const r of existingPasses) {
      const m = r.passNo?.match(bpRegex);
      if (m) {
        const n = parseInt(m[1], 10);
        if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
      }
    }
    const passNo = `BP-${year}-${String(maxSeq + 1).padStart(4, "0")}`;

    const result = await db.$transaction(async (tx) => {
      let feeAssignmentId: string | null = null;
      if (parsed.createLinkedFee && totalFee > 0) {
        const fee = await createFlexibleLinkedFee(tx, {
          collegeId: student.collegeId,
          studentId: student.id,
          title: `Transport Fee — ${route.routeName} / ${stop.stopName} (${parsed.linkFeeUnits} ${cycleShort}${parsed.linkFeeUnits > 1 ? "s" : ""})`,
          amount: totalFee,
          dueDate: new Date(parsed.startDate),
          label: "Flexible Transport Fee Balance",
        });
        feeAssignmentId = fee.id;
      }
      return tx.transportAllocation.create({
        data: {
          collegeId: student.collegeId,
          routeId: route.id,
          stopId: stop.id,
          vehicleId: route.vehicleId ?? null,
          academicSessionId: parsed.academicSessionId || null,
          studentId: student.id,
          startDate: new Date(parsed.startDate),
          feeAssignmentId,
          feeAmount: totalFee,
          passNo,
          remarks: parsed.remarks || null,
        },
      });
    });

    await writeAuditLog({
      ctx,
      collegeId: student.collegeId,
      module: "TRANSPORT",
      action: "ALLOCATE_TRANSPORT_WITH_FEE",
      entityType: "TransportAllocation",
      entityId: result.id,
      newValue: {
        student: student.fullName,
        route: route.routeName,
        stop: stop.stopName,
        passNo,
        linkedFeeAmount: parsed.createLinkedFee ? totalFee : 0,
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json(
      { data: result, linkedFeeAmount: parsed.createLinkedFee ? totalFee : 0 },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
