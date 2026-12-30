import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { requireAgentSession } from "@/lib/agent-portal-auth";
import {
  ensureThreeLedgerAgent2026Schema,
  generateNextStudentCollectionReceiptNo,
  toNum,
} from "@/lib/agent-fixed-rates";
import { getIstDateKey } from "@/lib/ist-date";

export const dynamic = "force-dynamic";

const createCollectionSchema = z.object({
  targetKey: z.string().trim().min(3, "Select a student"), // "student:<id>" or "lead:<id>"
  paymentDate: z.string().trim().optional(),
  amountInr: z.coerce.number().positive("Amount must be greater than 0"),
  paymentMode: z.enum(["CASH", "UPI", "BANK_TRANSFER", "CHEQUE"]),
  referenceUtr: z.string().trim().max(120).optional().nullable(),
  remarks: z.string().trim().max(500).optional().nullable(),
});

export async function GET(req: NextRequest) {
  try {
    const { agent } = await requireAgentSession();
    await ensureThreeLedgerAgent2026Schema();

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search")?.trim().toLowerCase() || "";

    const [collections, students, pendingLeads] = await Promise.all([
      db.agentStudentCollection.findMany({
        where: { agentId: agent.id },
        include: {
          student: {
            select: {
              id: true,
              fullName: true,
              enrollmentNo: true,
              course: { select: { name: true } },
            },
          },
          lead: {
            select: {
              id: true,
              fullName: true,
              referenceNo: true,
              department: true,
              masterCourseId: true,
            },
          },
        },
        orderBy: [{ paymentDate: "desc" }, { createdAt: "desc" }],
      }),
      db.student.findMany({
        where: { agentId: agent.id },
        select: {
          id: true,
          fullName: true,
          enrollmentNo: true,
          phone: true,
          agentQuotedStudentFee: true,
          course: { select: { name: true, masterCourseId: true } },
          college: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      db.lead.findMany({
        where: {
          agentId: agent.id,
          approvedStudentId: null,
          approvalStatus: { not: "REJECTED" },
        },
        select: {
          id: true,
          fullName: true,
          referenceNo: true,
          phone: true,
          agentQuotedStudentFee: true,
          department: true,
          masterCourseId: true,
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const collectedByKey = new Map<string, number>();
    for (const c of collections) {
      if (c.status !== "POSTED") continue;
      const amt = toNum(c.amountInr);
      if (c.studentId) {
        collectedByKey.set(`student:${c.studentId}`, (collectedByKey.get(`student:${c.studentId}`) ?? 0) + amt);
      } else if (c.leadId) {
        collectedByKey.set(`lead:${c.leadId}`, (collectedByKey.get(`lead:${c.leadId}`) ?? 0) + amt);
      }
    }

    const studentOptions = [
      ...students.map((s) => {
        const quoted = toNum(s.agentQuotedStudentFee);
        const collected = collectedByKey.get(`student:${s.id}`) ?? 0;
        return {
          targetKey: `student:${s.id}`,
          kind: "ENROLLED" as const,
          fullName: s.fullName,
          refNo: s.enrollmentNo,
          phone: s.phone,
          courseName: s.course.name,
          collegeName: s.college.name,
          quotedFee: quoted,
          collected,
          pending: Math.max(0, quoted - collected),
        };
      }),
      ...pendingLeads.map((l) => {
        const quoted = toNum(l.agentQuotedStudentFee);
        const collected = collectedByKey.get(`lead:${l.id}`) ?? 0;
        return {
          targetKey: `lead:${l.id}`,
          kind: "PENDING_COLLEGE" as const,
          fullName: l.fullName,
          refNo: l.referenceNo || "PENDING",
          phone: l.phone,
          courseName: l.department || "Pending Course",
          collegeName: "Pending College Assignment",
          quotedFee: quoted,
          collected,
          pending: Math.max(0, quoted - collected),
        };
      }),
    ];

    // Running balance per student on chronological collections
    const ascCollections = [...collections].reverse();
    const runningPaid = new Map<string, number>();
    const quotedMap = new Map(studentOptions.map((o) => [o.targetKey, o.quotedFee]));
    const balanceById = new Map<string, number>();
    for (const c of ascCollections) {
      const k = c.studentId ? `student:${c.studentId}` : c.leadId ? `lead:${c.leadId}` : "";
      if (c.status === "POSTED" && k) {
        runningPaid.set(k, (runningPaid.get(k) ?? 0) + toNum(c.amountInr));
      }
      const q = quotedMap.get(k) ?? 0;
      balanceById.set(c.id, Math.max(0, q - (runningPaid.get(k) ?? 0)));
    }

    let formatted = collections.map((c) => ({
      id: c.id,
      receiptNo: c.receiptNo,
      paymentDate: c.paymentDate.toISOString().slice(0, 10),
      studentName: c.student?.fullName ?? c.lead?.fullName ?? "Student",
      enrollmentOrRef: c.student?.enrollmentNo ?? c.lead?.referenceNo ?? "—",
      courseName: c.student?.course?.name ?? c.lead?.department ?? "—",
      amountInr: toNum(c.amountInr),
      runningBalance: balanceById.get(c.id) ?? 0,
      paymentMode: c.paymentMode,
      referenceUtr: c.referenceUtr,
      remarks: c.remarks,
      status: c.status,
    }));

    if (search) {
      formatted = formatted.filter((r) =>
        `${r.receiptNo} ${r.studentName} ${r.enrollmentOrRef} ${r.courseName}`.toLowerCase().includes(search)
      );
    }

    return NextResponse.json(
      {
        studentOptions,
        collections: formatted,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const { ctx, agent } = await requireAgentSession();
    await ensureThreeLedgerAgent2026Schema();

    const parsed = createCollectionSchema.parse(await req.json());
    const [kind, id] = parsed.targetKey.split(":");
    if (!id || (kind !== "student" && kind !== "lead")) {
      return NextResponse.json({ error: "Invalid student selection." }, { status: 400 });
    }

    let studentId: string | null = null;
    let leadId: string | null = null;
    let collegeId: string | null = null;
    let masterCourseId: string | null = null;

    if (kind === "student") {
      const st = await db.student.findUnique({
        where: { id },
        select: { id: true, agentId: true, collegeId: true, course: { select: { masterCourseId: true } } },
      });
      if (!st || st.agentId !== agent.id) {
        return NextResponse.json({ error: "Forbidden: Student does not belong to you." }, { status: 403 });
      }
      studentId = st.id;
      collegeId = st.collegeId;
      masterCourseId = st.course.masterCourseId;
    } else {
      const ld = await db.lead.findUnique({
        where: { id },
        select: { id: true, agentId: true, masterCourseId: true, approvedStudentId: true },
      });
      if (!ld || ld.agentId !== agent.id) {
        return NextResponse.json({ error: "Forbidden: Student lead does not belong to you." }, { status: 403 });
      }
      leadId = ld.id;
      studentId = ld.approvedStudentId ?? null;
      masterCourseId = ld.masterCourseId ?? null;
    }

    const dateKey = parsed.paymentDate?.trim() || getIstDateKey();
    const paymentDate = new Date(`${dateKey}T00:00:00.000Z`);

    // CRITICAL: Ledger 1 NEVER posts to AMKA EduLink /accounts!
    const receiptNo = await generateNextStudentCollectionReceiptNo(db);
    const created = await db.agentStudentCollection.create({
      data: {
        receiptNo,
        agentId: agent.id,
        studentId,
        leadId,
        collegeId,
        masterCourseId,
        paymentDate,
        amountInr: parsed.amountInr,
        paymentMode: parsed.paymentMode,
        referenceUtr: parsed.referenceUtr || null,
        remarks: parsed.remarks || null,
        status: "POSTED",
        recordedBy: ctx.fullName || agent.agencyName,
      },
    });

    await writeAuditLog({
      ctx,
      module: "agent_portal",
      action: "RECORD_AGENT_STUDENT_COLLECTION",
      entityType: "AgentStudentCollection",
      entityId: created.id,
      ipAddress: await getRequestIp(),
      newValue: {
        receiptNo,
        agentId: agent.id,
        studentId,
        leadId,
        amountInr: parsed.amountInr,
      },
    });

    return NextResponse.json({ collection: created }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
