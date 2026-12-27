import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess, getAccessibleCollegeIds } from "@/lib/tenant";
import { loadCustomLogoBufferForPdf } from "@/lib/pdf/receipt-data";
import { getPublicSiteSettings } from "@/lib/site-settings";
import { getFeeSummaryMap } from "@/lib/hostel-transport-helpers";
import {
  generateBulkBusPassesPdf,
  generateBusManifestPdf,
  generateGatePassPdf,
  generateHostelAllotmentSlipPdf,
  generateHostelRosterPdf,
} from "@/lib/pdf/hostel-transport-pdfs";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("hostel:read");
    const sp = req.nextUrl.searchParams;
    const type = (sp.get("type") || "").toLowerCase();
    const id = sp.get("id")?.trim() || "";
    const routeId = sp.get("routeId")?.trim() || "";
    const collegeId = sp.get("collegeId")?.trim() || "";
    const allowed = getAccessibleCollegeIds(ctx);

    const [siteSettings, logoSetting] = await Promise.all([
      getPublicSiteSettings(),
      db.siteSetting.findUnique({ where: { key: "custom_logo" } }).catch(() => null),
    ]);
    const logoBuffer = await loadCustomLogoBufferForPdf(
      logoSetting
        ? {
            driver: logoSetting.driver || "blob",
            storageKey: logoSetting.value,
            mimeType: logoSetting.mimeType || "image/png",
          }
        : null
    );

    if (type === "allotment") {
      const alloc = await db.hostelAllocation.findUnique({
        where: { id },
        include: {
          student: { include: { college: true, course: true } },
          room: { include: { hostel: true } },
        },
      });
      if (!alloc) return NextResponse.json({ error: "Hostel allocation not found." }, { status: 404 });
      assertCollegeAccess(ctx, alloc.collegeId);
      if (ctx.role === "STUDENT" && alloc.studentId !== ctx.studentProfileId) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      const pdf = await generateHostelAllotmentSlipPdf({
        brandName: siteSettings.brandName,
        logoBuffer,
        studentName: alloc.student.fullName,
        enrollmentNo: alloc.student.enrollmentNo,
        collegeName: alloc.student.college.name,
        courseName: alloc.student.course.name,
        phone: alloc.student.phone,
        hostelName: alloc.room.hostel.name,
        hostelType: alloc.room.hostel.type,
        wardenName: alloc.room.hostel.wardenName,
        wardenPhone: alloc.room.hostel.wardenPhone,
        roomNo: alloc.room.roomNo,
        floor: alloc.room.floor,
        bedNo: alloc.bedNo,
        startDate: alloc.startDate,
        feeAmount: Number(alloc.feeAmount),
        messFee: Number(alloc.messFee),
        cautionDeposit: Number(alloc.cautionDepositAmount),
        depositStatus: alloc.depositStatus,
        emergencyGuardian: alloc.emergencyGuardianName,
        guardianPhone: alloc.guardianPhone,
      });
      return new NextResponse(new Uint8Array(pdf), {
        headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="Allotment_${alloc.student.enrollmentNo}.pdf"`, "Cache-Control": "private, no-store" },
      });
    }

    if (type === "gatepass") {
      const gp = await db.hostelGatePass.findUnique({
        where: { id },
        include: {
          student: { include: { course: true } },
          allocation: { include: { room: { include: { hostel: true } } } },
        },
      });
      if (!gp) return NextResponse.json({ error: "Gate pass not found." }, { status: 404 });
      assertCollegeAccess(ctx, gp.collegeId);
      if (ctx.role === "STUDENT" && gp.studentId !== ctx.studentProfileId) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      const pdf = await generateGatePassPdf({
        brandName: siteSettings.brandName,
        logoBuffer,
        passNo: gp.passNo,
        passType: gp.passType,
        status: gp.status,
        studentName: gp.student.fullName,
        enrollmentNo: gp.student.enrollmentNo,
        courseName: gp.student.course.name,
        hostelName: gp.allocation.room.hostel.name,
        roomNo: gp.allocation.room.roomNo,
        bedNo: gp.allocation.bedNo,
        destination: gp.destination,
        reason: gp.reason,
        outDatetime: gp.outDatetime,
        expectedReturnDatetime: gp.expectedReturnDatetime,
        parentConsentVerified: gp.parentConsentVerified,
        guardianPhone: gp.allocation.guardianPhone,
      });
      return new NextResponse(new Uint8Array(pdf), {
        headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${gp.passNo}.pdf"`, "Cache-Control": "private, no-store" },
      });
    }

    if (type === "hostel-roster") {
      if (ctx.role === "STUDENT") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      const allocWhere: Record<string, unknown> = { isActive: true };
      if (allowed === null) {
        if (collegeId) allocWhere.collegeId = collegeId;
      } else {
        allocWhere.collegeId = collegeId && allowed.includes(collegeId) ? collegeId : { in: allowed };
      }
      const allocs = await db.hostelAllocation.findMany({
        where: allocWhere,
        orderBy: [{ room: { hostel: { name: "asc" } } }, { room: { roomNo: "asc" } }, { bedNo: "asc" }],
        include: {
          student: { include: { course: { select: { name: true } } } },
          room: { include: { hostel: { select: { name: true } } } },
        },
      });
      const feeMap = await getFeeSummaryMap(allocs.map((a) => a.feeAssignmentId));
      const pdf = await generateHostelRosterPdf(
        siteSettings.brandName,
        "Hostel Occupancy & Dues Roster",
        allocs.map((a) => ({
          hostel: a.room.hostel.name,
          room: a.room.roomNo,
          bed: `Bed ${a.bedNo}`,
          enroll: a.student.enrollmentNo,
          student: a.student.fullName,
          course: a.student.course.name,
          phone: a.student.phone,
          due: a.feeAssignmentId ? feeMap.get(a.feeAssignmentId)?.pendingAmount ?? 0 : 0,
        })),
        logoBuffer
      );
      return new NextResponse(new Uint8Array(pdf), {
        headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="Hostel_Roster_${Date.now()}.pdf"`, "Cache-Control": "private, no-store" },
      });
    }

    if (type === "bus-manifest" || type === "bus-passes-bulk") {
      if (ctx.role === "STUDENT") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      const route = routeId
        ? await db.transportRoute.findUnique({ where: { id: routeId }, include: { vehicle: true } })
        : null;
      const where: Record<string, unknown> = { isActive: true };
      if (route) where.routeId = route.id;
      if (allowed === null) {
        if (collegeId) where.collegeId = collegeId;
      } else {
        where.collegeId = collegeId && allowed.includes(collegeId) ? collegeId : { in: allowed };
      }
      const allocs = await db.transportAllocation.findMany({
        where,
        orderBy: [{ stop: { sequence: "asc" } }, { student: { fullName: "asc" } }],
        include: {
          student: { include: { college: { select: { name: true } }, course: { select: { name: true } } } },
          route: true,
          stop: true,
        },
      });
      if (type === "bus-manifest") {
        const pdf = await generateBusManifestPdf(
          siteSettings.brandName,
          route ? route.routeName : "All Routes",
          route ? `${route.vehicleNo} · Driver: ${route.driverName} (${route.driverPhone})` : `${allocs.length} Active Riders`,
          allocs.map((a) => ({
            passNo: a.passNo || "—",
            stop: a.stop.stopName,
            pickup: a.stop.pickupTime || "",
            enroll: a.student.enrollmentNo,
            student: a.student.fullName,
            course: a.student.course.name,
            phone: a.student.phone,
          })),
          logoBuffer
        );
        return new NextResponse(new Uint8Array(pdf), {
          headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="Bus_Manifest_${Date.now()}.pdf"`, "Cache-Control": "private, no-store" },
        });
      }
      const pdf = await generateBulkBusPassesPdf(
        siteSettings.brandName,
        allocs.map((a) => ({
          passNo: a.passNo || `BP-${a.id.slice(-4).toUpperCase()}`,
          studentName: a.student.fullName,
          enrollmentNo: a.student.enrollmentNo,
          collegeName: a.student.college.name,
          courseName: a.student.course.name,
          routeName: a.route.routeName,
          stopName: a.stop.stopName,
          pickupTime: a.stop.pickupTime || "",
          vehicleNo: a.route.vehicleNo,
          driverPhone: a.route.driverPhone,
        })),
        logoBuffer
      );
      return new NextResponse(new Uint8Array(pdf), {
        headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="Bulk_Bus_Passes_${Date.now()}.pdf"`, "Cache-Control": "private, no-store" },
      });
    }

    return NextResponse.json({ error: "Invalid PDF type." }, { status: 400 });
  } catch (err) {
    return handleApiError(err);
  }
}
