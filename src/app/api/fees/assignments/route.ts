import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError, parsePagination } from "@/lib/api-response";
import { assertCollegeAccess, buildCollegeWhere } from "@/lib/tenant";
import { assignFeeSchema, splitInstallments } from "@/lib/validators/phase3";
import { InstallmentStatus } from "@prisma/client";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("fees:read");
    const { searchParams } = req.nextUrl;
    const { page, limit, skip, search } = parsePagination(searchParams);
    const requestedCollegeId = searchParams.get("collegeId");
    const duesOnly = searchParams.get("duesOnly") === "true";

    const collegeWhere = buildCollegeWhere(ctx, requestedCollegeId);
    const where = {
      ...collegeWhere,
      ...(ctx.role === "STUDENT" ? { studentId: ctx.studentProfileId ?? "__none__" } : {}),
      ...(duesOnly
        ? {
            installments: {
              some: {
                status: {
                  in: [
                    InstallmentStatus.PENDING,
                    InstallmentStatus.PARTIAL,
                    InstallmentStatus.OVERDUE,
                  ],
                },
              },
            },
          }
        : {}),
      ...(search
        ? {
            OR: [
              { title: { contains: search, mode: "insensitive" as const } },
              { student: { fullName: { contains: search, mode: "insensitive" as const } } },
              { student: { enrollmentNo: { contains: search, mode: "insensitive" as const } } },
            ],
          }
        : {}),
    };

    const [data, total, allInstallments] = await Promise.all([
      db.studentFeeAssignment.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          college: { select: { id: true, code: true, name: true } },
          student: {
            select: {
              id: true,
              enrollmentNo: true,
              fullName: true,
              email: true,
              course: { select: { code: true, name: true } },
              session: { select: { label: true } },
            },
          },
          installments: {
            orderBy: { installmentNo: "asc" },
            include: {
              allocations: {
                orderBy: { payment: { paidAt: "asc" } },
                include: {
                  payment: {
                    select: {
                      id: true,
                      amount: true,
                      method: true,
                      status: true,
                      referenceNo: true,
                      notes: true,
                      isTestMode: true,
                      paidAt: true,
                      createdAt: true,
                      receipt: { select: { id: true, receiptNo: true, issuedAt: true } },
                    },
                  },
                },
              },
            },
          },
        },
      }),
      db.studentFeeAssignment.count({ where }),
      db.feeInstallment.findMany({
        where: {
          ...collegeWhere,
          ...(ctx.role === "STUDENT"
            ? { assignment: { studentId: ctx.studentProfileId ?? "__none__" } }
            : {}),
        },
        select: { amountDue: true, lateFine: true, amountPaid: true, status: true },
      }),
    ]);

    const summary = allInstallments.reduce(
      (acc, i) => {
        const due = Number(i.amountDue) + Number(i.lateFine);
        const paid = Number(i.amountPaid);
        acc.totalBilled += due;
        acc.totalCollected += paid;
        acc.totalPending += Math.max(0, due - paid);
        return acc;
      },
      { totalBilled: 0, totalCollected: 0, totalPending: 0 }
    );

    return NextResponse.json({
      data,
      summary,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("fees:manage");
    const body = await req.json();
    const parsed = assignFeeSchema.parse(body);

    const student = await db.student.findUnique({ where: { id: parsed.studentId } });
    if (!student) {
      return NextResponse.json({ error: "Student not found." }, { status: 404 });
    }
    assertCollegeAccess(ctx, student.collegeId);

    if (parsed.discountAmount > parsed.grossAmount) {
      return NextResponse.json(
        { error: "Discount cannot exceed gross fee amount." },
        { status: 400 }
      );
    }

    const netAmount = Math.max(0, parsed.grossAmount - parsed.discountAmount);
    const isFlexible = parsed.paymentType !== "FIXED";

    if (isFlexible) {
      // Optional overall final due date (defaults to 1 year from today for sorting/schema compatibility)
      let dueDate = new Date();
      if (parsed.firstDueDate) {
        const candidate = new Date(parsed.firstDueDate);
        if (Number.isNaN(candidate.getTime())) {
          return NextResponse.json({ error: "Invalid due date." }, { status: 400 });
        }
        dueDate = candidate;
      } else {
        dueDate.setFullYear(dueDate.getFullYear() + 1);
      }

      const created = await db.studentFeeAssignment.create({
        data: {
          collegeId: student.collegeId,
          studentId: student.id,
          feeStructureId: parsed.feeStructureId || null,
          title: parsed.title,
          grossAmount: parsed.grossAmount,
          discountAmount: parsed.discountAmount,
          discountReason: parsed.discountReason || null,
          netAmount,
          installments: {
            create: [
              {
                collegeId: student.collegeId,
                installmentNo: 1,
                label: "Flexible Fee Balance",
                dueDate,
                amountDue: netAmount,
                status: InstallmentStatus.PENDING,
              },
            ],
          },
        },
        include: { installments: { orderBy: { installmentNo: "asc" } } },
      });

      await writeAuditLog({
        ctx,
        collegeId: student.collegeId,
        module: "FEES",
        action: "ASSIGN_STUDENT_FEE_FLEXIBLE",
        entityType: "StudentFeeAssignment",
        entityId: created.id,
        newValue: {
          studentId: student.id,
          enrollmentNo: student.enrollmentNo,
          grossAmount: parsed.grossAmount,
          discountAmount: parsed.discountAmount,
          discountReason: parsed.discountReason,
          netAmount,
          paymentType: "FLEXIBLE",
        },
        ipAddress: await getRequestIp(),
      });

      return NextResponse.json({ data: created }, { status: 201 });
    }

    // Backward-compatible Fixed Installments split
    if (!parsed.firstDueDate) {
      return NextResponse.json(
        { error: "First due date is required for fixed installments." },
        { status: 400 }
      );
    }
    const firstDue = new Date(parsed.firstDueDate);
    if (Number.isNaN(firstDue.getTime())) {
      return NextResponse.json({ error: "Invalid first due date." }, { status: 400 });
    }
    const slices = splitInstallments(netAmount, parsed.installmentsCount ?? 2);

    const created = await db.studentFeeAssignment.create({
      data: {
        collegeId: student.collegeId,
        studentId: student.id,
        feeStructureId: parsed.feeStructureId || null,
        title: parsed.title,
        grossAmount: parsed.grossAmount,
        discountAmount: parsed.discountAmount,
        discountReason: parsed.discountReason || null,
        netAmount,
        installments: {
          create: slices.map((amt, idx) => {
            const dueDate = new Date(firstDue);
            dueDate.setMonth(dueDate.getMonth() + idx * 3);
            return {
              collegeId: student.collegeId,
              installmentNo: idx + 1,
              label: `Installment ${idx + 1} of ${slices.length}`,
              dueDate,
              amountDue: amt,
              status: InstallmentStatus.PENDING,
            };
          }),
        },
      },
      include: { installments: { orderBy: { installmentNo: "asc" } } },
    });

    await writeAuditLog({
      ctx,
      collegeId: student.collegeId,
      module: "FEES",
      action: "ASSIGN_STUDENT_FEE",
      entityType: "StudentFeeAssignment",
      entityId: created.id,
      newValue: {
        studentId: student.id,
        enrollmentNo: student.enrollmentNo,
        grossAmount: parsed.grossAmount,
        discountAmount: parsed.discountAmount,
        discountReason: parsed.discountReason,
        netAmount,
        paymentType: "FIXED",
        installmentsCount: slices.length,
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
