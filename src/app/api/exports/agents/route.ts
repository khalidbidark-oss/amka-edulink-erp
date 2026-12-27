import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildExcelBuffer } from "@/lib/excel";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requirePermission("reports:export");
    const collegeId = req.nextUrl.searchParams.get("collegeId")?.trim() || null;

    const agents = await db.agentProfile.findMany({
      orderBy: { agentCode: "asc" },
      include: {
        user: { select: { fullName: true, email: true, phone: true, isActive: true } },
        students: {
          where: collegeId && collegeId !== "ALL" ? { collegeId } : undefined,
          select: { id: true },
        },
        commissionLedgers: {
          where: collegeId && collegeId !== "ALL" ? { collegeId } : undefined,
          select: { amount: true, status: true },
        },
      },
    });

    const rows = agents.map((a) => {
      const earned = a.commissionLedgers.reduce((s, c) => s + Number(c.amount), 0);
      const paid = a.commissionLedgers.filter((c) => c.status === "PAID").reduce((s, c) => s + Number(c.amount), 0);
      return {
        code: a.agentCode,
        name: a.user.fullName,
        agency: a.agencyName,
        phone: a.user.phone || "—",
        email: a.user.email,
        location: [a.city, a.state].filter(Boolean).join(", ") || "—",
        students: a.students.length,
        earned: Math.round(earned),
        paid: Math.round(paid),
        pending: Math.round(Math.max(0, earned - paid)),
        status: a.isActive && a.user.isActive ? "Active" : "Inactive",
      };
    });

    const buf = await buildExcelBuffer(
      "Agents & Commissions",
      [
        { header: "Agent Code", key: "code", width: 14 },
        { header: "Agent Name", key: "name", width: 24 },
        { header: "Agency Name", key: "agency", width: 26 },
        { header: "Phone", key: "phone", width: 15 },
        { header: "Email", key: "email", width: 26 },
        { header: "City / State", key: "location", width: 22 },
        { header: "Students", key: "students", width: 11 },
        { header: "Earned (INR)", key: "earned", width: 14 },
        { header: "Paid (INR)", key: "paid", width: 14 },
        { header: "Pending (INR)", key: "pending", width: 14 },
        { header: "Status", key: "status", width: 11 },
      ],
      rows
    );

    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="AMKA_Agents_Commissions.xlsx"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
