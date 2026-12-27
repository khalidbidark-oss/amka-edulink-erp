import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { buildExcelBuffer } from "@/lib/excel";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: Only Super Admin can export Security & Audit Logs." },
        { status: 403 }
      );
    }

    const collegeId = req.nextUrl.searchParams.get("collegeId")?.trim() || null;

    const logs = await db.auditLog.findMany({
      where: collegeId && collegeId !== "ALL" ? { collegeId } : undefined,
      orderBy: { createdAt: "desc" },
      take: 1000,
      include: { college: { select: { code: true } } },
    });

    const buf = await buildExcelBuffer(
      "Audit Logs",
      [
        { header: "Timestamp", key: "ts", width: 20 },
        { header: "Actor Email", key: "email", width: 26 },
        { header: "Role", key: "role", width: 16 },
        { header: "College", key: "col", width: 12 },
        { header: "Module", key: "mod", width: 15 },
        { header: "Action", key: "action", width: 26 },
        { header: "Entity", key: "entity", width: 20 },
        { header: "Entity ID", key: "eid", width: 22 },
        { header: "IP", key: "ip", width: 16 },
      ],
      logs.map((l) => ({
        ts: l.createdAt.toISOString().replace("T", " ").slice(0, 19),
        email: l.actorEmail || "—",
        role: l.actorRole || "—",
        col: l.college?.code || "GLOBAL",
        mod: l.module,
        action: l.action,
        entity: l.entityType,
        eid: l.entityId,
        ip: l.ipAddress || "—",
      }))
    );

    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="AMKA_Security_Audit_Logs.xlsx"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
