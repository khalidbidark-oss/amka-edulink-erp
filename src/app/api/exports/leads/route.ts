import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildAgentScopedWhere } from "@/lib/tenant";
import { buildExcelBuffer } from "@/lib/excel";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("reports:export");
    const requestedCollegeId = req.nextUrl.searchParams.get("collegeId");
    const where = buildAgentScopedWhere(ctx, requestedCollegeId);

    const leads = await db.lead.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        college: { select: { code: true } },
        course: { select: { code: true } },
        agent: { select: { agentCode: true } },
      },
    });

    const buffer = await buildExcelBuffer(
      "Leads CRM",
      [
        { header: "College", key: "college", width: 12 },
        { header: "Full Name", key: "fullName", width: 24 },
        { header: "Phone", key: "phone", width: 16 },
        { header: "Email", key: "email", width: 26 },
        { header: "Course", key: "course", width: 14 },
        { header: "Source", key: "source", width: 14 },
        { header: "Status", key: "status", width: 14 },
        { header: "Agent", key: "agent", width: 16 },
        { header: "City", key: "city", width: 16 },
        { header: "Next Follow-up", key: "nextFollowUp", width: 18 },
      ],
      leads.map((l) => ({
        college: l.college?.code ?? "AMKA HQ",
        fullName: l.fullName,
        phone: l.phone,
        email: l.email ?? "",
        course: l.course?.code ?? "",
        source: l.source,
        status: l.status,
        agent: l.agent?.agentCode ?? "",
        city: l.city ?? "",
        nextFollowUp: l.nextFollowUpAt ? l.nextFollowUpAt.toISOString().slice(0, 10) : "",
      }))
    );

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="amka-edulink-leads.xlsx"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
