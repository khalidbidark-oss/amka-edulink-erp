import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { formatBillingCycleShort, hostelAllocateSchema } from "@/lib/validators/phase6";
import { checkGenderHostelMismatch, createFlexibleLinkedFee } from "@/lib/hostel-transport-helpers";

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("hostel:manage");
    const body = await req.json();
    const parsed = hostelAllocateSchema.parse(body);

    const [room, student, existingActive] = await Promise.all([
      db.hostelRoom.findUnique({
        where: { id: parsed.roomId },
        include: { hostel: true, allocations: { where: { isActive: true } } },
      }),
      db.student.findUnique({ where: { id: parsed.studentId } }),
      db.hostelAllocation.findFirst({
        where: { studentId: parsed.studentId, isActive: true },
        include: { room: { include: { hostel: true } } },
      }),
    ]);

    if (!room || !student) {
      return NextResponse.json({ error: "Room or student not found." }, { status: 404 });
    }

    assertCollegeAccess(ctx, student.collegeId);
    if (room.collegeId !== null && student.collegeId !== room.collegeId) {
      return NextResponse.json(
        { error: "This hostel belongs to a different college than the selected student." },
        { status: 400 }
      );
    }

    // Strict ONE active hostel bed per student!
    if (existingActive) {
      return NextResponse.json(
        {
          error: `${student.fullName} already holds an active bed: ${existingActive.room.hostel.name} — Room ${existingActive.room.roomNo}, Bed ${existingActive.bedNo}. Use "Shift / Transfer Room" or vacate their current bed first.`,
          existingAllocationId: existingActive.id,
        },
        { status: 409 }
      );
    }

    // Gender vs Hostel Type guard
    const mismatch = checkGenderHostelMismatch(student.gender, room.hostel.type);
    if (mismatch) {
      if (ctx.role !== "SUPER_ADMIN") {
        return NextResponse.json({ error: mismatch }, { status: 400 });
      }
      if (!parsed.confirmGenderMismatch) {
        return NextResponse.json(
          { error: mismatch, requiresConfirm: true },
          { status: 422 }
        );
      }
    }

    if (room.allocations.length >= room.capacity) {
      return NextResponse.json(
        { error: `Room ${room.roomNo} is full (${room.capacity}/${room.capacity} beds occupied).` },
        { status: 409 }
      );
    }

    // Pick lowest free bed number (or validated requested bedNo)
    const takenBeds = new Set(room.allocations.map((a) => a.bedNo));
    let bedNo = parsed.bedNo ?? 1;
    if (parsed.bedNo) {
      if (takenBeds.has(parsed.bedNo)) {
        return NextResponse.json({ error: `Bed ${parsed.bedNo} is already occupied.` }, { status: 409 });
      }
    } else {
      while (takenBeds.has(bedNo)) bedNo += 1;
    }

    const baseFee =
      parsed.customFeeAmount !== null && parsed.customFeeAmount !== undefined
        ? Math.round(parsed.customFeeAmount)
        : Math.round(Number(room.monthlyFee) * parsed.linkFeeUnits);
    const messFee = Math.round(parsed.messFee ?? 0);
    const totalFee = baseFee + messFee;
    const cycleShort = formatBillingCycleShort(room.billingCycle);

    const result = await db.$transaction(async (tx) => {
      let feeAssignmentId: string | null = null;
      if (parsed.createLinkedFee && totalFee > 0) {
        const fee = await createFlexibleLinkedFee(tx, {
          collegeId: student.collegeId,
          studentId: student.id,
          title: `Hostel Fee — ${room.hostel.name} Room ${room.roomNo} (${parsed.linkFeeUnits} ${cycleShort}${parsed.linkFeeUnits > 1 ? "s" : ""})`,
          amount: totalFee,
          dueDate: new Date(parsed.startDate),
          label: "Flexible Hostel Fee Balance",
        });
        feeAssignmentId = fee.id;
      }

      const bedRecord = await tx.hostelBed.upsert({
        where: { roomId_bedNumber: { roomId: room.id, bedNumber: bedNo } },
        create: {
          roomId: room.id,
          bedNumber: bedNo,
          bedLabel: `Bed ${bedNo}`,
          status: "OCCUPIED",
        },
        update: { status: "OCCUPIED" },
      });

      const alloc = await tx.hostelAllocation.create({
        data: {
          collegeId: student.collegeId,
          roomId: room.id,
          bedId: bedRecord.id,
          academicSessionId: parsed.academicSessionId || null,
          studentId: student.id,
          bedNo,
          startDate: new Date(parsed.startDate),
          feeAssignmentId,
          feeAmount: baseFee,
          messFee,
          cautionDepositAmount: parsed.cautionDepositAmount ?? 0,
          depositStatus: parsed.depositStatus ?? "PENDING",
          emergencyGuardianName: parsed.emergencyGuardianName || null,
          guardianPhone: parsed.guardianPhone || null,
          remarks: parsed.remarks || null,
        },
      });
      return { alloc, feeAssignmentId };
    });

    await writeAuditLog({
      ctx,
      collegeId: student.collegeId,
      module: "HOSTEL",
      action: "ALLOCATE_BED_WITH_FEE",
      entityType: "HostelAllocation",
      entityId: result.alloc.id,
      newValue: {
        student: student.fullName,
        hostel: room.hostel.name,
        room: room.roomNo,
        bedNo,
        linkedFeeAmount: totalFee,
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json(
      { data: result.alloc, linkedFeeAmount: parsed.createLinkedFee ? totalFee : 0 },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
