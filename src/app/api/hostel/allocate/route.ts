import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { hostelAllocateSchema } from "@/lib/validators/phase6";
import { InstallmentStatus } from "@prisma/client";

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("hostel:manage");
    const body = await req.json();
    const parsed = hostelAllocateSchema.parse(body);

    const [room, student] = await Promise.all([
      db.hostelRoom.findUnique({
        where: { id: parsed.roomId },
        include: { hostel: true, allocations: { where: { isActive: true } } },
      }),
      db.student.findUnique({ where: { id: parsed.studentId } }),
    ]);

    if (!room || !student) {
      return NextResponse.json({ error: "Room or student not found." }, { status: 404 });
    }
    assertCollegeAccess(ctx, room.collegeId);
    if (student.collegeId !== room.collegeId) {
      return NextResponse.json({ error: "Student and room must belong to the same college." }, { status: 400 });
    }

    if (room.allocations.length >= room.capacity) {
      return NextResponse.json(
        { error: `Room ${room.roomNo} is full (${room.capacity}/${room.capacity} beds occupied).` },
        { status: 409 }
      );
    }

    const bedNo = room.allocations.length + 1;
    const totalFee = Math.round(Number(room.monthlyFee) * parsed.linkFeeMonths);

    const result = await db.$transaction(async (tx) => {
      const alloc = await tx.hostelAllocation.create({
        data: {
          collegeId: room.collegeId,
          roomId: room.id,
          studentId: student.id,
          bedNo,
          startDate: new Date(parsed.startDate),
        },
      });

      // Automatically link Hostel Fee into the student's Fees & Installments ledger!
      const feeAssignment = await tx.studentFeeAssignment.create({
        data: {
          collegeId: room.collegeId,
          studentId: student.id,
          title: `Hostel Fee — ${room.hostel.name} Room ${room.roomNo} (${parsed.linkFeeMonths} mo)`,
          grossAmount: totalFee,
          discountAmount: 0,
          netAmount: totalFee,
          installments: {
            create: {
              collegeId: room.collegeId,
              installmentNo: 1,
              label: "Hostel Fee Installment",
              dueDate: new Date(parsed.startDate),
              amountDue: totalFee,
              status: InstallmentStatus.PENDING,
            },
          },
        },
      });

      return { alloc, feeAssignment };
    });

    await writeAuditLog({
      ctx,
      collegeId: room.collegeId,
      module: "HOSTEL",
      action: "ALLOCATE_BED_WITH_FEE",
      entityType: "HostelAllocation",
      entityId: result.alloc.id,
      newValue: { room: room.roomNo, bedNo, linkedFeeAmount: totalFee },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: result.alloc, linkedFeeAmount: totalFee }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
