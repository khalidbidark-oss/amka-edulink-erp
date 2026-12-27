import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { ensureAgents2026Schema } from "@/lib/agents-schema-bootstrap";
import {
  accrueAgentCommissionForStudent,
  reevaluateAgentCommissionsForStudent,
  round2,
} from "@/lib/agent-commission-engine";
import { buildCollegeWhere } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("commissions:read");
    if (ctx.role === "AGENT") {
      return NextResponse.json(
        { error: "Forbidden: agents must use /api/agent-portal/commissions." },
        { status: 403 }
      );
    }
    await ensureAgents2026Schema();

    const sp = req.nextUrl.searchParams;
    const requestedCollegeId = sp.get("collegeId")?.trim() || null;
    const agentId = sp.get("agentId")?.trim() || null;
    const courseId = sp.get("courseId")?.trim() || null;
    const sessionId = sp.get("sessionId")?.trim() || null;
    const status = sp.get("status")?.trim() || null;
    const sync = sp.get("sync") === "true";

    // Optional manual sync to backfill referred students who don't yet have an agent_commissions row
    if (sync) {
      const referredStudents = await db.student.findMany({
        where: { agentId: { not: null } },
        select: { id: true, agentId: true, collegeId: true, courseId: true, sessionId: true },
        take: 300,
      });
      for (const st of referredStudents) {
        if (!st.agentId) continue;
        await accrueAgentCommissionForStudent(db, {
          studentId: st.id,
          collegeId: st.collegeId,
          courseId: st.courseId,
          sessionId: st.sessionId,
          agentId: st.agentId,
        });
        await reevaluateAgentCommissionsForStudent(db, st.id);
      }
    }

    const baseWhere = buildCollegeWhere(
      ctx,
      requestedCollegeId && requestedCollegeId !== "ALL" ? requestedCollegeId : null
    );

    const rows = await db.agentCommission.findMany({
      where: {
        ...baseWhere,
        ...(agentId ? { agentId } : {}),
        ...(courseId ? { courseId } : {}),
        ...(sessionId && sessionId !== "ALL" ? { academicSessionId: sessionId } : {}),
        ...(status && status !== "ALL" ? { status } : {}),
      },
      orderBy: [{ createdAt: "desc" }],
      include: {
        agent: {
          select: { id: true, agentCode: true, agencyName: true, tdsApplicable: true, tdsRatePct: true },
        },
        student: {
          select: {
            id: true,
            fullName: true,
            enrollmentNo: true,
            phone: true,
            status: true,
            studentFeeAssignments: {
              select: {
                netAmount: true,
                installments: { select: { amountDue: true, lateFine: true, amountPaid: true } },
              },
            },
          },
        },
        college: { select: { id: true, name: true, code: true } },
        course: { select: { id: true, name: true, code: true } },
        academicSession: { select: { id: true, label: true } },
        rule: { select: { id: true, label: true, calcType: true, value: true } },
      },
    });

    const data = rows.map((r) => {
      let studentFeeBilled = 0;
      let studentFeePaid = 0;
      for (const a of r.student.studentFeeAssignments) {
        if (a.installments.length > 0) {
          for (const i of a.installments) {
            studentFeeBilled += Number(i.amountDue) + Number(i.lateFine);
            studentFeePaid += Number(i.amountPaid);
          }
        } else {
          studentFeeBilled += Number(a.netAmount);
        }
      }

      return {
        id: r.id,
        agentId: r.agentId,
        studentId: r.studentId,
        collegeId: r.collegeId,
        courseId: r.courseId,
        academicSessionId: r.academicSessionId,
        ruleId: r.ruleId,
        grossCommissionInr: Number(r.grossCommissionInr),
        tdsDeductedInr: Number(r.tdsDeductedInr),
        netPayableInr: Number(r.netPayableInr),
        paidAmountInr: Number(r.paidAmountInr),
        balancePayableInr: Number(r.balancePayableInr),
        status: r.status,
        unlockTrigger: r.unlockTrigger,
        minFeeThresholdInr: Number(r.minFeeThresholdInr),
        unlockedAt: r.unlockedAt,
        remarks: r.remarks,
        createdAt: r.createdAt,
        agent: r.agent,
        student: {
          id: r.student.id,
          fullName: r.student.fullName,
          enrollmentNo: r.student.enrollmentNo,
          phone: r.student.phone,
          status: r.student.status,
          feeBilled: round2(studentFeeBilled),
          feePaid: round2(studentFeePaid),
          feePending: Math.max(0, round2(studentFeeBilled - studentFeePaid)),
        },
        college: r.college,
        course: r.course,
        academicSession: r.academicSession,
        rule: r.rule ? { ...r.rule, value: Number(r.rule.value) } : null,
      };
    });

    const summary = {
      locked: round2(
        data.filter((d) => d.status === "LOCKED_WAITING_FEE").reduce((s, d) => s + d.netPayableInr, 0)
      ),
      payable: round2(
        data
          .filter((d) => d.status === "PAYABLE" || d.status === "PARTIALLY_PAID")
          .reduce((s, d) => s + d.balancePayableInr, 0)
      ),
      paid: round2(data.reduce((s, d) => s + d.paidAmountInr, 0)),
      onHold: round2(
        data.filter((d) => d.status === "ON_HOLD_CANCELLED").reduce((s, d) => s + d.netPayableInr, 0)
      ),
    };

    return NextResponse.json({ data, summary }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err);
  }
}
