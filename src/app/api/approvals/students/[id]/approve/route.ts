import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ApplicationStatus, LeadStatus, Prisma, UserRole } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { assignYearFeesToStudentInTx } from "@/lib/year-fees";
import { transferCentralIntakeAdvanceInTx } from "@/lib/fee-accounting";
import { accrueAgentCommissionForStudent } from "@/lib/agent-commission-engine";
import {
  ensureThreeLedgerAgent2026Schema,
  resolveEffectiveCollegeRate,
  resolveEffectiveFixedRate,
} from "@/lib/agent-fixed-rates";

export const dynamic = "force-dynamic";

const TX_OPTIONS = { maxWait: 10000, timeout: 25000 };

const approveSchema = z.object({
  collegeId: z.string().trim().min(1, "Please select an Affiliated College"),
  courseId: z.string().trim().min(1, "Please confirm a Course for the selected college"),
  sessionId: z.string().trim().min(1, "Please select an Academic Session"),
  agentQuotedStudentFee: z.coerce.number().min(0).optional().nullable(),
  amkaFixedNetRate: z.coerce.number().min(0).optional().nullable(),
  lockedCollegeRateInr: z.coerce.number().min(0).optional().nullable(),
});

/**
 * POST /api/approvals/students/[id]/approve
 * Atomically creates Application(CONFIRMED) + Student record (carrying personal, academic
 * and encrypted Aadhaar fields), prevents duplicate admissions, marks the website registration
 * APPROVED, and writes an Audit Log inside one transaction.
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("admissions:confirm");
    const isSuperAdmin = String(ctx.role).toUpperCase() === "SUPER_ADMIN";
    if (!isSuperAdmin && ctx.role !== UserRole.COLLEGE_ADMIN && ctx.role !== UserRole.ADMISSION_STAFF) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await context.params;
    const body = await req.json();
    const parsed = approveSchema.parse(body);
    if (!isSuperAdmin) {
      assertCollegeAccess(ctx, parsed.collegeId);
    }
    await ensureThreeLedgerAgent2026Schema();
    const ipAddress = await getRequestIp();

    const result = await db.$transaction(async (tx) => {
      const lead = await tx.lead.findUnique({
        where: { id },
        include: { application: { select: { id: true, applicationNo: true, student: { select: { id: true, enrollmentNo: true } } } } },
      });
      if (!lead) {
        return { error: "Student registration not found.", status: 404 as const };
      }
      if (lead.approvalStatus === "APPROVED" || lead.approvedStudentId || lead.application?.student) {
        return {
          error: `This registration is already approved (${lead.application?.student?.enrollmentNo ?? lead.approvedStudentId ?? ""}).`,
          status: 409 as const,
        };
      }

      const [college, course, session] = await Promise.all([
        tx.college.findUnique({ where: { id: parsed.collegeId }, select: { id: true, code: true, name: true, isActive: true } }),
        tx.course.findFirst({ where: { id: parsed.courseId, collegeId: parsed.collegeId }, select: { id: true, code: true, name: true, masterCourseId: true, totalSeats: true, filledSeats: true } }),
        tx.academicSession.findFirst({
          where: { id: parsed.sessionId, OR: [{ collegeId: parsed.collegeId }, { collegeId: null }] },
          select: { id: true, label: true },
        }),
      ]);

      if (!college) return { error: "Selected affiliated college not found.", status: 404 as const };
      if (!course) return { error: "Selected course does not belong to this affiliated college.", status: 400 as const };
      if (!session) return { error: "Selected academic session does not belong to this affiliated college.", status: 400 as const };
      if (course.filledSeats >= course.totalSeats) {
        return { error: "No seats remaining in the selected course. Increase seat capacity first.", status: 409 as const };
      }

      const refNo =
        lead.referenceNo ||
        `AMKA-${lead.createdAt.getFullYear()}-${lead.id.replace(/[^a-zA-Z0-9]/g, "").slice(-6).toUpperCase()}`;

      // Generate unique Application & Enrollment numbers safely
      const year = new Date().getFullYear();
      const [appCount, studentCount] = await Promise.all([
        tx.application.count({ where: { collegeId: college.id } }),
        tx.student.count({ where: { collegeId: college.id } }),
      ]);
      const applicationNo = `${college.code}-APP-${year}-${String(appCount + 1).padStart(4, "0")}`;
      const enrollmentNo = `${college.code}-${year}-${String(studentCount + 1).padStart(4, "0")}`;
      const safeEmail =
        lead.email && lead.email.trim().length > 0
          ? lead.email.trim()
          : `${refNo.toLowerCase()}@student.amkaedulink.local`;

      // Reuse existing linked Application if present, else create CONFIRMED Application
      const app = lead.application
        ? await tx.application.update({
            where: { id: lead.application.id },
            data: {
              collegeId: college.id,
              courseId: course.id,
              sessionId: session.id,
              status: ApplicationStatus.CONFIRMED,
              confirmedAt: new Date(),
              applicantName: lead.fullName,
              email: safeEmail,
              phone: lead.phone,
              dob: lead.dob,
              guardianName: lead.fatherName,
              address: lead.aadhaarAddress,
              city: lead.city,
              state: lead.state,
              aadhaarEncrypted: lead.aadhaarEncrypted,
              aadhaarLast4: lead.aadhaarLast4,
              meritScore: lead.twelfthPercent,
            },
          })
        : await tx.application.create({
            data: {
              collegeId: college.id,
              courseId: course.id,
              sessionId: session.id,
              leadId: lead.id,
              agentId: lead.agentId,
              applicationNo,
              currentStep: 4,
              status: ApplicationStatus.CONFIRMED,
              applicantName: lead.fullName,
              email: safeEmail,
              phone: lead.phone,
              dob: lead.dob,
              guardianName: lead.fatherName,
              motherName: lead.motherName,
              address: lead.aadhaarAddress,
              city: lead.city,
              state: lead.state,
              aadhaarEncrypted: lead.aadhaarEncrypted,
              aadhaarLast4: lead.aadhaarLast4,
              tenthPercent: lead.tenthPercent,
              twelfthPercent: lead.twelfthPercent,
              englishMarks: lead.englishMarks,
              physicsMarks: lead.physicsMarks,
              chemistryMarks: lead.chemistryMarks,
              biologyMarks: lead.biologyMarks,
              neetRank: lead.neetRank,
              meritScore: lead.twelfthPercent,
              submittedAt: lead.createdAt,
              confirmedAt: new Date(),
            },
          });

      const resolvedAmkaRateObj =
        lead.agentId && course.masterCourseId
          ? await resolveEffectiveFixedRate({
              agentId: lead.agentId,
              collegeId: college.id,
              masterCourseId: course.masterCourseId,
              academicSessionId: session.id,
            })
          : null;
      const resolvedColRateObj = course.masterCourseId
        ? await resolveEffectiveCollegeRate({
            collegeId: college.id,
            masterCourseId: course.masterCourseId,
            academicSessionId: session.id,
          })
        : null;

      const finalLockedAmkaRate =
        isSuperAdmin &&
        parsed.amkaFixedNetRate !== undefined &&
        parsed.amkaFixedNetRate !== null
          ? parsed.amkaFixedNetRate
          : resolvedAmkaRateObj
            ? Number(resolvedAmkaRateObj.year1FixedRateInr)
            : lead.amkaFixedNetRate;

      const finalLockedCollegeRate =
        isSuperAdmin &&
        parsed.lockedCollegeRateInr !== undefined &&
        parsed.lockedCollegeRateInr !== null
          ? parsed.lockedCollegeRateInr
          : resolvedColRateObj
            ? Number(resolvedColRateObj.agreedCollegeRateInr)
            : null;

      const student = await tx.student.create({
        data: {
          collegeId: college.id,
          applicationId: app.id,
          courseId: course.id,
          sessionId: session.id,
          admissionSessionId: session.id,
          currentYear: lead.admissionYear || 1,
          currentSemester:
            (lead.admissionYear || 1) === 1
              ? "1st Year"
              : (lead.admissionYear || 1) === 2
                ? "2nd Year"
                : (lead.admissionYear || 1) === 3
                  ? "3rd Year"
                  : `${lead.admissionYear}th Year`,
          agentId: lead.agentId,
          enrollmentNo,
          fullName: lead.fullName,
          email: safeEmail,
          phone: lead.phone,
          dob: lead.dob,
          guardianName: lead.fatherName,
          motherName: lead.motherName,
          tenthPercent: lead.tenthPercent,
          twelfthPercent: lead.twelfthPercent,
          neetRank: lead.neetRank,
          address: lead.aadhaarAddress,
          city: lead.city,
          state: lead.state,
          aadhaarEncrypted: lead.aadhaarEncrypted,
          aadhaarLast4: lead.aadhaarLast4,
          agentQuotedStudentFee:
            parsed.agentQuotedStudentFee !== undefined && parsed.agentQuotedStudentFee !== null
              ? parsed.agentQuotedStudentFee
              : lead.agentQuotedStudentFee,
          amkaFixedNetRate: finalLockedAmkaRate,
          lockedAmkaRateInr: finalLockedAmkaRate,
          lockedCollegeRateInr: finalLockedCollegeRate,
          rateLockedAt: new Date(),
          rateLockedBy: ctx.userId,
          agentFeePackageNotes: lead.agentFeePackageNotes,
          whatsappOptIn: true,
        },
      });

      // Link any pre-approval Ledger 1 collections onto the newly created Student record
      await tx.agentStudentCollection.updateMany({
        where: { leadId: lead.id, studentId: null },
        data: { studentId: student.id, collegeId: college.id },
      });

      const autoFees = await assignYearFeesToStudentInTx(tx, {
        studentId: student.id,
        collegeId: college.id,
        courseId: course.id,
        sessionId: session.id,
        yearNumber: 1,
        isKarnatakaStudent: null,
        channel: lead.agentId ? "AMKA_DIRECT" : "COLLEGE_DIRECT",
        actorUserId: ctx.userId,
      });

      if (autoFees.totalNetAmount > 0) {
        await transferCentralIntakeAdvanceInTx(tx, {
          studentId: student.id,
          targetCollegeId: college.id,
          billedReceivable: autoFees.totalNetAmount,
          isCrossBank: Boolean(lead.collegeId && lead.collegeId !== college.id),
          transferDate: new Date(),
          actorUserId: ctx.userId,
        });
      }

      let accruedCommission: number | null = null;
      if (lead.agentId) {
        const commRes = await accrueAgentCommissionForStudent(tx, {
          studentId: student.id,
          collegeId: college.id,
          courseId: course.id,
          sessionId: session.id,
          agentId: lead.agentId,
        });
        if (commRes.grossAmount && commRes.grossAmount > 0) {
          accruedCommission = commRes.grossAmount;
        }
      }

      await Promise.all([
        tx.course.update({
          where: { id: course.id },
          data: { filledSeats: { increment: 1 } },
        }),
        tx.lead.update({
          where: { id: lead.id },
          data: {
            referenceNo: refNo,
            collegeId: college.id,
            courseId: course.id,
            collegeAssigned: true,
            assignedCollegeId: college.id,
            approvedStudentId: student.id,
            approvalStatus: "APPROVED",
            status: LeadStatus.CONVERTED,
            rejectionReason: null,
            reviewedById: ctx.userId,
            reviewedAt: new Date(),
          },
        }),
        tx.auditLog.create({
          data: {
            collegeId: college.id,
            actorUserId: ctx.userId,
            actorEmail: ctx.email,
            actorRole: ctx.role,
            module: "APPROVALS",
            action: lead.agentId
              ? "AGENT_STUDENT_COLLEGE_ASSIGNED"
              : "APPROVE_STUDENT_REGISTRATION",
            entityType: "Lead",
            entityId: lead.id,
            newValue: {
              referenceNo: refNo,
              studentId: student.id,
              enrollmentNo: student.enrollmentNo,
              applicationNo: app.applicationNo,
              collegeName: college.name,
              courseName: course.name,
              sessionLabel: session.label,
            } as Prisma.InputJsonValue,
            ipAddress,
          },
        }),
      ]);

      return {
        studentId: student.id,
        enrollmentNo: student.enrollmentNo,
        applicationNo: app.applicationNo,
        collegeName: college.name,
        courseName: course.name,
        referenceNo: refNo,
        year1FeeHeadsAssigned: autoFees.assignedCount,
        year1FeeTotal: autoFees.totalNetAmount,
        accruedCommission,
      };
    }, TX_OPTIONS);

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    // Fire In-App Notification for Super Admin / College Admin / Linked Agent (non-blocking)
    try {
      const leadAgent = await db.lead.findUnique({
        where: { id },
        select: { agentId: true, agent: { select: { userId: true } } },
      });
      if (leadAgent?.agent?.userId) {
        await db.inAppNotification.create({
          data: {
            collegeId: parsed.collegeId,
            recipientUserId: leadAgent.agent.userId,
            category: "ADMISSION",
            title: "College Assigned & Student Admitted",
            message: `Student ${result.enrollmentNo} has been assigned to ${result.collegeName} (${result.courseName}).`,
            actionUrl: "/agent-portal/students",
            entityType: "Student",
            entityId: result.studentId,
          },
        });
      }
    } catch {
      // Non-blocking notification
    }

    return NextResponse.json({
      success: true,
      data: result,
      message: `Approved & admitted! Enrollment ID: ${result.enrollmentNo} (${result.collegeName}).`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
