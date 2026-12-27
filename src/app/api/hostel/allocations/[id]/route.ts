import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { hostelAllocUpdateSchema } from "@/lib/validators/phase6";
import {
  checkGenderHostelMismatch,
  tryCancelUnpaidLinkedFee,
} from "@/lib/hostel-transport-helpers";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("hostel:manage");
    const { id } = await context.params;
    const existing = await db.hostelAllocation.findUnique({
      where: { id },
      include: {
        room: { include: { hostel: true } },
        student: true,
      },
    });
    if (!existing) {
      return NextResponse.json({ error: "Hostel allocation not found." }, { status: 404 });
    }
    assertCollegeAccess(ctx, existing.collegeId);

    const body = await req.json();
    const parsed = hostelAllocUpdateSchema.parse(body);

    // SHIFT / TRANSFER ROOM
    if (parsed.action === "SHIFT") {
      if (!parsed.targetRoomId) {
        return NextResponse.json({ error: "Please select a target room." }, { status: 400 });
      }
      const targetRoom = await db.hostelRoom.findUnique({
        where: { id: parsed.targetRoomId },
        include: { hostel: true, allocations: { where: { isActive: true } } },
      });
      if (!targetRoom) {
        return NextResponse.json({ error: "Target room not found." }, { status: 404 });
      }
      if (targetRoom.collegeId !== null && existing.student.collegeId !== targetRoom.collegeId) {
        return NextResponse.json(
          { error: "Target room belongs to a different college than this student." },
          { status: 400 }
        );
      }
      if (targetRoom.allocations.length >= targetRoom.capacity) {
        return NextResponse.json(
          { error: `Room ${targetRoom.roomNo} is full (${targetRoom.capacity}/${targetRoom.capacity} beds).` },
          { status: 409 }
        );
      }

      const mismatch = checkGenderHostelMismatch(existing.student.gender, targetRoom.hostel.type);
      if (mismatch) {
        if (ctx.role !== "SUPER_ADMIN") {
          return NextResponse.json({ error: mismatch }, { status: 400 });
        }
        if (!parsed.confirmGenderMismatch) {
          return NextResponse.json({ error: mismatch, requiresConfirm: true }, { status: 422 });
        }
      }

      const takenBeds = new Set(targetRoom.allocations.map((a) => a.bedNo));
      let newBedNo = parsed.targetBedNo ?? 1;
      if (parsed.targetBedNo && takenBeds.has(parsed.targetBedNo)) {
        return NextResponse.json(
          { error: `Bed ${parsed.targetBedNo} in Room ${targetRoom.roomNo} is occupied.` },
          { status: 409 }
        );
      }
      while (!parsed.targetBedNo && takenBeds.has(newBedNo)) newBedNo += 1;

      const shiftNote = `Shifted from ${existing.room.hostel.name} Room ${existing.room.roomNo} (Bed ${existing.bedNo})`;

      const newAlloc = await db.$transaction(async (tx) => {
        if (existing.bedId) {
          await tx.hostelBed.update({
            where: { id: existing.bedId },
            data: { status: "VACANT" },
          });
        } else {
          await tx.hostelBed.updateMany({
            where: { roomId: existing.roomId, bedNumber: existing.bedNo },
            data: { status: "VACANT" },
          });
        }
        const nextBed = await tx.hostelBed.upsert({
          where: { roomId_bedNumber: { roomId: targetRoom.id, bedNumber: newBedNo } },
          create: {
            roomId: targetRoom.id,
            bedNumber: newBedNo,
            bedLabel: `Bed ${newBedNo}`,
            status: "OCCUPIED",
          },
          update: { status: "OCCUPIED" },
        });
        await tx.hostelAllocation.update({
          where: { id: existing.id },
          data: {
            isActive: false,
            vacatedAt: new Date(),
            vacateReason: `Shifted to ${targetRoom.hostel.name} Room ${targetRoom.roomNo} (Bed ${newBedNo})`,
          },
        });
        return tx.hostelAllocation.create({
          data: {
            collegeId: existing.collegeId,
            roomId: targetRoom.id,
            bedId: nextBed.id,
            academicSessionId: existing.academicSessionId,
            studentId: existing.studentId,
            bedNo: newBedNo,
            startDate: new Date(),
            feeAssignmentId: existing.feeAssignmentId,
            feeAmount: existing.feeAmount,
            messFee: existing.messFee,
            cautionDepositAmount: existing.cautionDepositAmount,
            depositStatus: existing.depositStatus,
            emergencyGuardianName: existing.emergencyGuardianName,
            guardianPhone: existing.guardianPhone,
            remarks: parsed.remarks ? `${shiftNote} — ${parsed.remarks}` : shiftNote,
          },
        });
      });

      await writeAuditLog({
        ctx,
        collegeId: existing.collegeId,
        module: "HOSTEL",
        action: "SHIFT_ROOM",
        entityType: "HostelAllocation",
        entityId: newAlloc.id,
        oldValue: { hostel: existing.room.hostel.name, room: existing.room.roomNo, bed: existing.bedNo },
        newValue: { hostel: targetRoom.hostel.name, room: targetRoom.roomNo, bed: newBedNo },
        ipAddress: await getRequestIp(),
      });

      return NextResponse.json({ data: newAlloc, message: `Shifted to ${targetRoom.hostel.name} Room ${targetRoom.roomNo} (Bed ${newBedNo}).` });
    }

    // EDIT ALLOCATION DETAILS
    const updated = await db.$transaction(async (tx) => {
      if (parsed.bedNo && parsed.bedNo !== existing.bedNo) {
        const bedTaken = await tx.hostelAllocation.findFirst({
          where: {
            id: { not: existing.id },
            roomId: existing.roomId,
            isActive: true,
            bedNo: parsed.bedNo,
          },
          select: { id: true },
        });
        if (bedTaken) {
          throw Object.assign(new Error(`Bed ${parsed.bedNo} is already occupied in this room.`), { status: 409 });
        }
      }

      const u = await tx.hostelAllocation.update({
        where: { id },
        data: {
          ...(parsed.bedNo !== undefined ? { bedNo: parsed.bedNo } : {}),
          ...(parsed.startDate ? { startDate: new Date(parsed.startDate) } : {}),
          ...(parsed.feeAmount !== undefined ? { feeAmount: parsed.feeAmount } : {}),
          ...(parsed.messFee !== undefined ? { messFee: parsed.messFee } : {}),
          ...(parsed.cautionDepositAmount !== undefined ? { cautionDepositAmount: parsed.cautionDepositAmount } : {}),
          ...(parsed.depositStatus !== undefined ? { depositStatus: parsed.depositStatus } : {}),
          ...(parsed.emergencyGuardianName !== undefined ? { emergencyGuardianName: parsed.emergencyGuardianName || null } : {}),
          ...(parsed.guardianPhone !== undefined ? { guardianPhone: parsed.guardianPhone || null } : {}),
          ...(parsed.remarks !== undefined ? { remarks: parsed.remarks || null } : {}),
        },
      });

      // Keep unpaid linked fee synced if feeAmount or messFee changed
      if (
        existing.feeAssignmentId &&
        (parsed.feeAmount !== undefined || parsed.messFee !== undefined)
      ) {
        const total =
          Number(parsed.feeAmount ?? existing.feeAmount) +
          Number(parsed.messFee ?? existing.messFee);
        const assignment = await tx.studentFeeAssignment.findUnique({
          where: { id: existing.feeAssignmentId },
          include: { installments: true },
        });
        if (assignment && assignment.installments.length === 1) {
          const paid = Number(assignment.installments[0].amountPaid);
          if (total >= paid) {
            await tx.studentFeeAssignment.update({
              where: { id: assignment.id },
              data: { grossAmount: total, netAmount: total },
            });
            await tx.feeInstallment.update({
              where: { id: assignment.installments[0].id },
              data: { amountDue: total },
            });
          }
        }
      }

      return u;
    });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "HOSTEL",
      action: "UPDATE_ALLOCATION",
      entityType: "HostelAllocation",
      entityId: id,
      newValue: { bedNo: updated.bedNo, feeAmount: Number(updated.feeAmount), messFee: Number(updated.messFee) },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: updated });
  } catch (err) {
    if (err instanceof Error && "status" in err && (err as { status: number }).status === 409) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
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
    const vacateReason = String(body.vacateReason ?? "Vacated by Super Admin").trim();
    const cancelUnpaidFee = Boolean(body.cancelUnpaidFee);
    const permanent = Boolean(body.permanent) && ctx.role === "SUPER_ADMIN";

    const existing = await db.hostelAllocation.findUnique({
      where: { id },
      include: { room: { include: { hostel: true } }, student: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Allocation not found." }, { status: 404 });
    }
    assertCollegeAccess(ctx, existing.collegeId);

    const outcome = await db.$transaction(async (tx) => {
      let feeNote = "";
      if (cancelUnpaidFee && existing.feeAssignmentId) {
        const res = await tryCancelUnpaidLinkedFee(tx, existing.feeAssignmentId);
        feeNote = res.note;
      }
      if (existing.bedId) {
        await tx.hostelBed.update({
          where: { id: existing.bedId },
          data: { status: "VACANT" },
        });
      } else {
        await tx.hostelBed.updateMany({
          where: { roomId: existing.roomId, bedNumber: existing.bedNo },
          data: { status: "VACANT" },
        });
      }
      if (permanent) {
        await tx.hostelAllocation.delete({ where: { id } });
      } else {
        await tx.hostelAllocation.update({
          where: { id },
          data: {
            isActive: false,
            vacatedAt: body.vacatedAt ? new Date(body.vacatedAt) : new Date(),
            vacateReason: vacateReason.slice(0, 300),
            ...(body.depositStatus && ["PENDING", "COLLECTED", "REFUNDED", "ADJUSTED"].includes(String(body.depositStatus))
              ? { depositStatus: body.depositStatus }
              : {}),
          },
        });
      }
      return feeNote;
    });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "HOSTEL",
      action: permanent ? "DELETE_ALLOCATION" : "VACATE_BED",
      entityType: "HostelAllocation",
      entityId: id,
      oldValue: {
        student: existing.student.fullName,
        hostel: existing.room.hostel.name,
        room: existing.room.roomNo,
        bed: existing.bedNo,
      },
      newValue: { vacateReason, feeNote: outcome },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ success: true, feeNote: outcome });
  } catch (err) {
    return handleApiError(err);
  }
}
