import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { handleApiError } from "@/lib/api-response";
import { requireAgentSession } from "@/lib/agent-portal-auth";
import { round2 } from "@/lib/agent-commission-engine";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { agent } = await requireAgentSession();

    const sp = req.nextUrl.searchParams;
    const search = sp.get("search")?.trim().toLowerCase() || "";
    const sessionId = sp.get("sessionId")?.trim() || null;
    const collegeId = sp.get("collegeId")?.trim() || null;
    const courseId = sp.get("courseId")?.trim() || null;
    const feeStatus = sp.get("feeStatus")?.trim() || "ALL";

    // STRICTLY own referred students ONLY (agentId derived from session!)
    const students = await db.student.findMany({
      where: {
        agentId: agent.id,
        ...(sessionId && sessionId !== "ALL" ? { sessionId } : {}),
        ...(collegeId && collegeId !== "ALL" ? { collegeId } : {}),
        ...(courseId && courseId !== "ALL" ? { courseId } : {}),
      },
      orderBy: { admittedAt: "desc" },
      select: {
        id: true,
        enrollmentNo: true,
        fullName: true,
        phone: true,
        email: true,
        photoKey: true,
        currentYear: true,
        currentSemester: true,
        status: true,
        admittedAt: true,
        college: { select: { id: true, name: true, code: true } },
        course: { select: { id: true, name: true, code: true } },
        session: { select: { id: true, label: true } },
        documents: { select: { verificationStatus: true } },
        studentFeeAssignments: {
          select: {
            netAmount: true,
            installments: {
              select: { amountDue: true, lateFine: true, amountPaid: true },
            },
          },
        },
        payments: {
          where: { status: "CAPTURED" },
          orderBy: { paidAt: "desc" },
          take: 1,
          select: { paidAt: true, createdAt: true },
        },
      },
    });

    let data = students.map((st) => {
      let totalBilled = 0;
      let totalPaid = 0;
      for (const a of st.studentFeeAssignments) {
        if (a.installments.length > 0) {
          for (const i of a.installments) {
            totalBilled += Number(i.amountDue) + Number(i.lateFine);
            totalPaid += Number(i.amountPaid);
          }
        } else {
          totalBilled += Number(a.netAmount);
        }
      }
      const pendingBalance = Math.max(0, round2(totalBilled - totalPaid));
      const docsApproved = st.documents.filter((d) => d.verificationStatus === "APPROVED").length;
      const docsStatus =
        st.documents.length === 0
          ? "PENDING"
          : docsApproved === st.documents.length
            ? "VERIFIED"
            : "PENDING";

      return {
        id: st.id,
        enrollmentNo: st.enrollmentNo,
        fullName: st.fullName,
        phone: st.phone,
        photoUrl: st.photoKey ? `/api/students/${st.id}/photo` : null,
        currentYear: st.currentYear,
        currentSemester: st.currentSemester,
        status: st.status,
        admittedAt: st.admittedAt,
        college: st.college,
        course: st.course,
        session: st.session,
        docsStatus,
        docsCount: st.documents.length,
        docsApproved,
        totalBilled: round2(totalBilled),
        totalPaid: round2(totalPaid),
        pendingBalance,
        lastPaymentDate: st.payments[0]?.paidAt ?? st.payments[0]?.createdAt ?? null,
      };
    });

    if (search) {
      data = data.filter(
        (s) =>
          s.fullName.toLowerCase().includes(search) ||
          s.enrollmentNo.toLowerCase().includes(search) ||
          s.phone.toLowerCase().includes(search) ||
          s.course.name.toLowerCase().includes(search)
      );
    }

    if (feeStatus === "PAID") {
      data = data.filter((s) => s.totalBilled > 0 && s.pendingBalance <= 0.01);
    } else if (feeStatus === "PENDING") {
      data = data.filter((s) => s.pendingBalance > 0.01);
    }

    // Also fetch central AMKA EduLink submissions by this agent not yet enrolled
    const pendingLeads = await db.lead.findMany({
      where: {
        agentId: agent.id,
        approvedStudentId: null,
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        referenceNo: true,
        fullName: true,
        phone: true,
        department: true,
        masterCourseId: true,
        admissionYear: true,
        approvalStatus: true,
        rejectionReason: true,
        createdAt: true,
        course: { select: { name: true, code: true } },
      },
    });

    const mcIds = Array.from(
      new Set(pendingLeads.map((l) => l.masterCourseId).filter((id): id is string => Boolean(id)))
    );
    const masterCourses =
      mcIds.length > 0
        ? await db.masterCourse.findMany({
            where: { id: { in: mcIds } },
            select: { id: true, name: true, code: true, department: true },
          })
        : [];
    const mcMap = new Map(masterCourses.map((mc) => [mc.id, mc]));

    const submittedLeads = pendingLeads.map((l) => {
      const mc = l.masterCourseId ? mcMap.get(l.masterCourseId) : null;
      return {
        id: l.id,
        referenceNo: l.referenceNo || l.id.slice(-6).toUpperCase(),
        fullName: l.fullName,
        phone: l.phone,
        department: l.department ?? mc?.department ?? "—",
        courseName: mc?.name ?? l.course?.name ?? "—",
        courseCode: mc?.code ?? l.course?.code ?? "",
        admissionYear: l.admissionYear ?? 1,
        approvalStatus: l.approvalStatus,
        rejectionReason: l.rejectionReason,
        createdAt: l.createdAt,
      };
    });

    return NextResponse.json({ data, submittedLeads }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return handleApiError(err);
  }
}
