import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";

export const dynamic = "force-dynamic";

const TX_OPTIONS = { maxWait: 10000, timeout: 25000 };

const bulkDeleteSchema = z.object({
  type: z.enum(["students", "agents"]),
  ids: z.array(z.string().trim().min(1)).min(1, "Select at least one entry").max(200),
});

/**
 * POST /api/approvals/bulk-delete
 * STRICTLY SUPER_ADMIN only — safely removes multiple unwanted/test Student or Agent
 * registrations inside a single atomic transaction while keeping enrolled Students
 * and active Agents intact, and saves a full snapshot in Audit Logs.
 */
export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("leads:write");
    if (String(ctx.role ?? "").trim().toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Super Admin can bulk delete registrations." },
        { status: 403 }
      );
    }

    const body = await req.json();
    const parsed = bulkDeleteSchema.parse(body);
    const uniqueIds = Array.from(new Set(parsed.ids));
    const ipAddress = await getRequestIp();

    if (parsed.type === "students") {
      const result = await db.$transaction(async (tx) => {
        const rows = await tx.lead.findMany({
          where: { id: { in: uniqueIds } },
          include: {
            college: { select: { name: true } },
            course: { select: { name: true } },
            application: { select: { id: true } },
          },
        });
        if (rows.length === 0) {
          return { deletedCount: 0, keptApprovedCount: 0 };
        }

        const rowIds = rows.map((r) => r.id);
        // Safely unlink any Application rows so enrolled Students are NEVER deleted
        await tx.application.updateMany({
          where: { leadId: { in: rowIds } },
          data: { leadId: null },
        });

        const snapshots = rows.map((r) => ({
          id: r.id,
          referenceNo:
            r.referenceNo ||
            `AMKA-${r.createdAt.getFullYear()}-${r.id.replace(/[^a-zA-Z0-9]/g, "").slice(-6).toUpperCase()}`,
          fullName: r.fullName,
          phone: r.phone,
          courseName: r.course?.name ?? null,
          collegeName: r.college?.name ?? null,
          approvalStatus: r.approvalStatus,
          keptEnrolledStudent: Boolean(r.approvedStudentId || r.application),
        }));

        await tx.auditLog.create({
          data: {
            collegeId: null,
            actorUserId: ctx.userId,
            actorEmail: ctx.email,
            actorRole: ctx.role,
            module: "APPROVALS",
            action: "BULK_DELETE_STUDENT_REGISTRATIONS",
            entityType: "Lead",
            entityId: `bulk:${rowIds.length}`,
            oldValue: {
              count: rows.length,
              deletedBy: ctx.email,
              deletedAt: new Date().toISOString(),
              records: snapshots,
            } as Prisma.InputJsonValue,
            newValue: { deleted: true } as Prisma.InputJsonValue,
            ipAddress,
          },
        });

        const deleted = await tx.lead.deleteMany({ where: { id: { in: rowIds } } });
        return {
          deletedCount: deleted.count,
          keptApprovedCount: snapshots.filter((s) => s.keptEnrolledStudent).length,
        };
      }, TX_OPTIONS);

      return NextResponse.json(
        {
          success: true,
          ...result,
          message:
            result.keptApprovedCount > 0
              ? `Deleted ${result.deletedCount} student registration(s). ${result.keptApprovedCount} enrolled student record(s) kept intact.`
              : `Deleted ${result.deletedCount} student registration(s).`,
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    // type === "agents"
    const result = await db.$transaction(async (tx) => {
      const rows = await tx.agentEnquiry.findMany({
        where: { id: { in: uniqueIds } },
      });
      if (rows.length === 0) {
        return { deletedCount: 0, keptApprovedCount: 0 };
      }
      const rowIds = rows.map((r) => r.id);
      const snapshots = rows.map((r) => ({
        id: r.id,
        referenceNo: r.referenceNo,
        fullName: r.fullName,
        agencyName: r.agencyName,
        phone: r.phone,
        email: r.email,
        status: r.status,
        keptApprovedAgent: Boolean(r.approvedAgentId),
      }));

      await tx.auditLog.create({
        data: {
          collegeId: null,
          actorUserId: ctx.userId,
          actorEmail: ctx.email,
          actorRole: ctx.role,
          module: "APPROVALS",
          action: "BULK_DELETE_AGENT_REGISTRATIONS",
          entityType: "AgentEnquiry",
          entityId: `bulk:${rowIds.length}`,
          oldValue: {
            count: rows.length,
            deletedBy: ctx.email,
            deletedAt: new Date().toISOString(),
            records: snapshots,
          } as Prisma.InputJsonValue,
          newValue: { deleted: true } as Prisma.InputJsonValue,
          ipAddress,
        },
      });

      const deleted = await tx.agentEnquiry.deleteMany({ where: { id: { in: rowIds } } });
      return {
        deletedCount: deleted.count,
        keptApprovedCount: snapshots.filter((s) => s.keptApprovedAgent).length,
      };
    }, TX_OPTIONS);

    return NextResponse.json(
      {
        success: true,
        ...result,
        message:
          result.keptApprovedCount > 0
            ? `Deleted ${result.deletedCount} agent enquiry(ies). ${result.keptApprovedCount} active agent login(s) kept intact.`
            : `Deleted ${result.deletedCount} agent registration(s).`,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
