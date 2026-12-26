import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess, TenantAccessError } from "@/lib/tenant";
import { generateBusPassPdf } from "@/lib/pdf/bus-pass";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("hostel:read");
    const { id } = await context.params;

    const alloc = await db.transportAllocation.findUnique({
      where: { id },
      include: {
        student: {
          include: {
            college: { select: { name: true, code: true } },
            course: { select: { name: true } },
          },
        },
        route: true,
        stop: true,
      },
    });
    if (!alloc) {
      return NextResponse.json({ error: "Transport allocation not found." }, { status: 404 });
    }
    assertCollegeAccess(ctx, alloc.collegeId);
    if (ctx.role === "STUDENT" && alloc.studentId !== ctx.studentProfileId) {
      throw new TenantAccessError("Forbidden", 403);
    }

    const passNo = alloc.passNo || `BUS-${alloc.id.slice(-6).toUpperCase()}`;
    const pdf = await generateBusPassPdf({
      passNo,
      studentName: alloc.student.fullName,
      enrollmentNo: alloc.student.enrollmentNo,
      collegeName: alloc.student.college.name,
      collegeCode: alloc.student.college.code,
      courseName: alloc.student.course.name,
      phone: alloc.student.phone,
      routeName: alloc.route.routeName,
      routeCode: alloc.route.routeCode,
      stopName: alloc.stop.stopName,
      pickupTime: alloc.stop.pickupTime,
      dropTime: alloc.stop.dropTime,
      vehicleNo: alloc.route.vehicleNo,
      driverName: alloc.route.driverName,
      driverPhone: alloc.route.driverPhone,
      startDate: alloc.startDate,
      feeAmount: Number(alloc.feeAmount || alloc.stop.monthlyFee),
      billingCycle: alloc.route.billingCycle,
    });

    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${passNo}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
