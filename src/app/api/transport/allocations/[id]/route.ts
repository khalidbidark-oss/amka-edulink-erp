import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { transportAllocUpdateSchema } from "@/lib/validators/phase6";
import { tryCancelUnpaidLinkedFee } from "@/lib/hostel-transport-helpers";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("hostel:manage");
    const { id } = await context.params;
    const existing = await db.transportAllocation.findUnique({
      where: { id },
      include: { route: true, stop: true, student: true },
    });
    if (!existing) return NextResponse.json({ error: "Transport allocation not found." }, { status: 404 });
    assertCollegeAccess(ctx, existing.collegeId);

    const body = await req.json();
    const parsed = transportAllocUpdateSchema.parse(body);

    const nextRouteId = parsed.routeId || existing.routeId;
    const nextStopId = parsed.stopId || existing.stopId;

    const [route, stop] = await Promise.all([
      db.transportRoute.findUnique({
        where: { id: nextRouteId },
        include: { vehicle: true, _count: { select: { allocations: { where: { isActive: true } } } } },
      }),
      db.transportStop.findUnique({ where: { id: nextStopId } }),
    ]);

    if (!route || !stop || stop.routeId !== route.id) {
      return NextResponse.json({ error: "Invalid route or stop selection." }, { status: 400 });
    }
    if (nextRouteId !== existing.routeId && route.vehicle && route._count.allocations >= route.vehicle.seatingCapacity) {
      return NextResponse.json(
        { error: `Vehicle ${route.vehicle.vehicleNo} on "${route.routeName}" is full.` },
        { status: 409 }
      );
    }

    const updated = await db.$transaction(async (tx) => {
      const u = await tx.transportAllocation.update({
        where: { id },
        data: {
          routeId: nextRouteId,
          stopId: nextStopId,
          ...(parsed.startDate ? { startDate: new Date(parsed.startDate) } : {}),
          ...(parsed.feeAmount !== undefined ? { feeAmount: parsed.feeAmount } : {}),
          ...(parsed.remarks !== undefined ? { remarks: parsed.remarks || null } : {}),
        },
      });
      if (existing.feeAssignmentId && parsed.feeAmount !== undefined) {
        const assignment = await tx.studentFeeAssignment.findUnique({
          where: { id: existing.feeAssignmentId },
          include: { installments: true },
        });
        if (assignment && assignment.installments.length === 1) {
          const paid = Number(assignment.installments[0].amountPaid);
          if (parsed.feeAmount >= paid) {
            await tx.studentFeeAssignment.update({
              where: { id: assignment.id },
              data: { grossAmount: parsed.feeAmount, netAmount: parsed.feeAmount },
            });
            await tx.feeInstallment.update({
              where: { id: assignment.installments[0].id },
              data: { amountDue: parsed.feeAmount },
            });
          }
        }
      }
      return u;
    });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "TRANSPORT",
      action: nextRouteId !== existing.routeId ? "SWITCH_ROUTE" : "UPDATE_ALLOCATION",
      entityType: "TransportAllocation",
      entityId: id,
      oldValue: { route: existing.route.routeName, stop: existing.stop.stopName },
      newValue: { route: route.routeName, stop: stop.stopName, feeAmount: Number(updated.feeAmount) },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: updated });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("hostel:manage");
    const { id } = await context.params;
    const body = await req.json().catch(() => ({}));
    const cancelReason = String(body.cancelReason ?? "Cancelled by Super Admin").trim();
    const cancelUnpaidFee = Boolean(body.cancelUnpaidFee);
    const permanent = Boolean(body.permanent) && ctx.role === "SUPER_ADMIN";

    const existing = await db.transportAllocation.findUnique({
      where: { id },
      include: { route: true, stop: true, student: true },
    });
    if (!existing) return NextResponse.json({ error: "Transport allocation not found." }, { status: 404 });
    assertCollegeAccess(ctx, existing.collegeId);

    const feeNote = await db.$transaction(async (tx) => {
      let note = "";
      if (cancelUnpaidFee && existing.feeAssignmentId) {
        const res = await tryCancelUnpaidLinkedFee(tx, existing.feeAssignmentId);
        note = res.note;
      }
      if (permanent) {
        await tx.transportAllocation.delete({ where: { id } });
      } else {
        await tx.transportAllocation.update({
          where: { id },
          data: {
            isActive: false,
            cancelledAt: new Date(),
            cancelReason: cancelReason.slice(0, 300),
          },
        });
      }
      return note;
    });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "TRANSPORT",
      action: permanent ? "DELETE_ALLOCATION" : "CANCEL_TRANSPORT",
      entityType: "TransportAllocation",
      entityId: id,
      oldValue: { student: existing.student.fullName, route: existing.route.routeName },
      newValue: { cancelReason, feeNote },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ success: true, feeNote });
  } catch (err) {
    return handleApiError(err);
  }
}
