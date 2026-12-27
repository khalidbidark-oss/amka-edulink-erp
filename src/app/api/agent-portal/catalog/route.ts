import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleApiError } from "@/lib/api-response";
import { requireAgentSession } from "@/lib/agent-portal-auth";
import { getAgentAllowedCollegeIds } from "@/lib/agent-commission-engine";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { agent } = await requireAgentSession();
    const allowedIds = getAgentAllowedCollegeIds(agent);

    const [colleges, sessions, courses] = await Promise.all([
      db.college.findMany({
        where: {
          isActive: true,
          ...(allowedIds ? { id: { in: allowedIds } } : {}),
        },
        orderBy: { name: "asc" },
        select: { id: true, name: true, code: true, city: true, state: true },
      }),
      db.academicSession.findMany({
        where: { isActive: true },
        orderBy: [{ isCurrent: "desc" }, { label: "desc" }],
        select: { id: true, label: true, collegeId: true, isCurrent: true },
      }),
      db.course.findMany({
        where: {
          isActive: true,
          ...(allowedIds ? { collegeId: { in: allowedIds } } : {}),
        },
        orderBy: { name: "asc" },
        select: { id: true, name: true, code: true, level: true, collegeId: true, eligibility: true },
      }),
    ]);

    return NextResponse.json(
      { colleges, sessions, courses },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
