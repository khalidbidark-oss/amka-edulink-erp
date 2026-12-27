import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildSelfCollegeWhere, getAccessibleCollegeIds } from "@/lib/tenant";
import { countVehicleComplianceAlerts } from "@/lib/hostel-transport-2026";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("hostel:read");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    const requestedCollegeId = req.nextUrl.searchParams.get("collegeId")?.trim() || null;
    const allowed = getAccessibleCollegeIds(ctx);

    let studentWhere: Record<string, unknown> = { status: "ACTIVE" };
    let scopedCollegeFilter: Record<string, unknown> = {};
    if (allowed === null) {
      if (requestedCollegeId) {
        studentWhere = { ...studentWhere, collegeId: requestedCollegeId };
        scopedCollegeFilter = { OR: [{ collegeId: requestedCollegeId }, { collegeId: null }] };
      }
    } else {
      const targetCollegeId = requestedCollegeId && allowed.includes(requestedCollegeId) ? requestedCollegeId : allowed[0];
      studentWhere = { ...studentWhere, collegeId: targetCollegeId ?? "__none__" };
      scopedCollegeFilter = { OR: [{ collegeId: targetCollegeId ?? "__none__" }, { collegeId: null }] };
    }

    const [colleges, sessions, faculty, students, rooms, gatePasses, vehicles, busAllocCount] =
      await Promise.all([
        db.college.findMany({
          where: { isActive: true, ...buildSelfCollegeWhere(ctx) },
          orderBy: { name: "asc" },
          select: { id: true, name: true, code: true },
        }),
        db.academicSession.findMany({
          where: {
            isActive: true,
            ...(requestedCollegeId
              ? { OR: [{ collegeId: requestedCollegeId }, { collegeId: null }] }
              : {}),
          },
          orderBy: [{ isCurrent: "desc" }, { label: "desc" }],
          select: { id: true, label: true, isCurrent: true, collegeId: true },
        }),
        db.staffProfile.findMany({
          where: { isActive: true, status: "ACTIVE", ...scopedCollegeFilter },
          orderBy: { fullName: "asc" },
          select: { id: true, fullName: true, phone: true, designation: true, employeeCode: true },
        }),
        ctx.role === "STUDENT"
          ? Promise.resolve([])
          : db.student.findMany({
              where: studentWhere,
              orderBy: { fullName: "asc" },
              take: 500,
              select: {
                id: true,
                fullName: true,
                enrollmentNo: true,
                phone: true,
                gender: true,
                collegeId: true,
                college: { select: { name: true, code: true } },
                course: { select: { name: true, code: true } },
                hostelAllocations: {
                  where: { isActive: true },
                  select: { id: true, roomId: true, bedNo: true, room: { select: { roomNo: true, hostel: { select: { name: true } } } } },
                },
                transportAllocations: {
                  where: { isActive: true },
                  select: { id: true, routeId: true, stopId: true, passNo: true, route: { select: { routeName: true } } },
                },
              },
            }),
        db.hostelRoom.findMany({
          where: { isActive: true, ...scopedCollegeFilter },
          select: { capacity: true, _count: { select: { allocations: { where: { isActive: true } } } } },
        }),
        db.hostelGatePass.findMany({
          where: {
            status: { in: ["OUT", "OVERDUE"] },
            ...(requestedCollegeId ? { collegeId: requestedCollegeId } : allowed !== null ? { collegeId: { in: allowed } } : {}),
          },
          select: { status: true, expectedReturnDatetime: true },
        }),
        db.transportVehicle.findMany({
          where: { isActive: true, ...scopedCollegeFilter },
          select: {
            seatingCapacity: true,
            insuranceExpiry: true,
            fitnessExpiry: true,
            permitExpiry: true,
            pucExpiry: true,
            isActive: true,
          },
        }),
        db.transportAllocation.count({
          where: {
            isActive: true,
            ...(requestedCollegeId ? { collegeId: requestedCollegeId } : allowed !== null ? { collegeId: { in: allowed } } : {}),
          },
        }),
      ]);

    const totalBeds = rooms.reduce((s, r) => s + r.capacity, 0);
    const occupiedBeds = rooms.reduce((s, r) => s + r._count.allocations, 0);
    const vacancyPct = totalBeds > 0 ? Math.round(((totalBeds - occupiedBeds) / totalBeds) * 100) : 0;

    const now = new Date();
    let currentlyOut = 0;
    let overdueCount = 0;
    for (const gp of gatePasses) {
      if (gp.status === "OVERDUE" || (gp.status === "OUT" && gp.expectedReturnDatetime < now)) {
        overdueCount++;
      } else if (gp.status === "OUT") {
        currentlyOut++;
      }
    }
    const inHostel = Math.max(0, occupiedBeds - currentlyOut - overdueCount);

    const totalBusSeats = vehicles.reduce((s, v) => s + v.seatingCapacity, 0);
    const complianceAlerts = countVehicleComplianceAlerts(vehicles);

    return NextResponse.json(
      {
        isSuperAdmin,
        colleges,
        sessions,
        faculty,
        students,
        kpis: {
          occupiedBeds,
          totalBeds,
          vacancyPct,
          inHostel,
          currentlyOut,
          overdueCount,
          busAllocated: busAllocCount,
          totalBusSeats,
          activeBuses: vehicles.length,
          complianceAlerts,
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
