import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess, buildCollegeWhere } from "@/lib/tenant";
import { assignFeeSchema, parseFlexibleDate, splitInstallments } from "@/lib/validators/phase3";
import { InstallmentStatus } from "@prisma/client";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("fees:read");
    const { searchParams } = req.nextUrl;
    const requestedCollegeId = searchParams.get("collegeId")?.trim() || null;
    const duesOnly = searchParams.get("duesOnly") === "true";
    const search = (searchParams.get("search") ?? "").trim();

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

    const todayStart = new Date();
    todayStart.setUTCHours(0, 0, 0, 0);
    const todayEnd = new Date();
    todayEnd.setUTCHours(23, 59, 59, 999);

    const [data, allInstallments, todayPayments] = await Promise.all([
      db.studentFeeAssignment.findMany({
        where,
        take: 500,
        orderBy: [{ student: { fullName: "asc" } }, { createdAt: "desc" }],
        include: {
          college: { select: { id: true, code: true, name: true } },
          session: { select: { id: true, label: true } },
          student: {
            select: {
              id: true,
              enrollmentNo: true,
              fullName: true,
              email: true,
              phone: true,
              guardianName: true,
              collegeId: true,
              currentYear: true,
              isKarnatakaStudent: true,
              course: { select: { id: true, code: true, name: true } },
              session: { select: { id: true, label: true } },
              admissionSession: { select: { id: true, label: true } },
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
                      receivedByName: true,
                      voidedAt: true,
                      voidReason: true,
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
      db.feeInstallment.findMany({
        where: {
          ...collegeWhere,
          ...(ctx.role === "STUDENT"
            ? { assignment: { studentId: ctx.studentProfileId ?? "__none__" } }
            : {}),
        },
        select: { amountDue: true, lateFine: true, amountPaid: true },
      }),
      db.payment.findMany({
        where: {
          ...collegeWhere,
          status: "CAPTURED",
          paidAt: { gte: todayStart, lte: todayEnd },
          ...(ctx.role === "STUDENT" ? { studentId: ctx.studentProfileId ?? "__none__" } : {}),
        },
        select: { amount: true, method: true },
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
      {
        totalBilled: 0,
        totalCollected: 0,
        totalPending: 0,
        todayTotal: 0,
        todayCash: 0,
        todayDigital: 0,
      }
    );

    for (const tp of todayPayments) {
      const amt = Number(tp.amount);
      summary.todayTotal += amt;
      if (tp.method === "CASH") summary.todayCash += amt;
      else summary.todayDigital += amt;
    }

    return NextResponse.json(
      {
        data,
        summary,
        pagination: { page: 1, limit: 500, total: data.length, totalPages: 1 },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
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
      const dueDate = parsed.firstDueDate
        ? parseFlexibleDate(parsed.firstDueDate)
        : (() => {
            const d = new Date();
            d.setFullYear(d.getFullYear() + 1);
            return d;
          })();

      const created = await db.studentFeeAssignment.create({
        data: {
          collegeId: student.collegeId,
          studentId: student.id,
          feeStructureId: parsed.feeStructureId || null,
          sessionId: parsed.sessionId || student.sessionId,
          yearNumber: parsed.yearNumber ?? student.currentYear ?? 1,
          yearLabel:
            parsed.yearLabel ||
            `${(parsed.yearNumber ?? student.currentYear ?? 1) === 1 ? "1st" : (parsed.yearNumber ?? student.currentYear ?? 1) === 2 ? "2nd" : (parsed.yearNumber ?? student.currentYear ?? 1) === 3 ? "3rd" : `${parsed.yearNumber ?? student.currentYear ?? 1}th`} Year`,
          feeHeadId: parsed.feeHeadId || null,
          headCode: parsed.headCode || null,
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
        newValue: { studentId: student.id, title: parsed.title, netAmount, paymentType: "FLEXIBLE" },
        ipAddress: await getRequestIp(),
      });

      return NextResponse.json({ data: created }, { status: 201 });
    }

    if (!parsed.firstDueDate) {
      return NextResponse.json(
        { error: "First due date is required for fixed installments." },
        { status: 400 }
      );
    }
    const firstDue = parseFlexibleDate(parsed.firstDueDate);
    const slices = splitInstallments(netAmount, parsed.installmentsCount ?? 2);

    const created = await db.studentFeeAssignment.create({
      data: {
        collegeId: student.collegeId,
        studentId: student.id,
        feeStructureId: parsed.feeStructureId || null,
        sessionId: parsed.sessionId || student.sessionId,
        yearNumber: parsed.yearNumber ?? student.currentYear ?? 1,
        yearLabel:
          parsed.yearLabel ||
          `${(parsed.yearNumber ?? student.currentYear ?? 1) === 1 ? "1st" : (parsed.yearNumber ?? student.currentYear ?? 1) === 2 ? "2nd" : (parsed.yearNumber ?? student.currentYear ?? 1) === 3 ? "3rd" : `${parsed.yearNumber ?? student.currentYear ?? 1}th`} Year`,
        feeHeadId: parsed.feeHeadId || null,
        headCode: parsed.headCode || null,
        title: parsed.title,
        grossAmount: parsed.grossAmount,
        discountAmount: parsed.discountAmount,
        discountReason: parsed.discountReason || null,
        netAmount,
        installments: {
          create: slices.map((amt, idx) => {
            const due = new Date(firstDue);
            due.setMonth(due.getMonth() + idx);
            return {
              collegeId: student.collegeId,
              installmentNo: idx + 1,
              label: `Installment ${idx + 1} of ${slices.length}`,
              dueDate: due,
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
      action: "ASSIGN_STUDENT_FEE_FIXED",
      entityType: "StudentFeeAssignment",
      entityId: created.id,
      newValue: { studentId: student.id, title: parsed.title, netAmount, count: slices.length },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
