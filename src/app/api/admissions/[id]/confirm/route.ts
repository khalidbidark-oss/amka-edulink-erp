import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { assertCollegeAccess } from "@/lib/tenant";
import { assignYearFeesToStudentInTx } from "@/lib/year-fees";
import { accrueAgentCommissionForStudent } from "@/lib/agent-commission-engine";
import {
  ApplicationStatus,
} from "@prisma/client";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("admissions:confirm");
    const { id } = await context.params;
    const ip = await getRequestIp();

    const result = await db.$transaction(async (tx) => {
      const app = await tx.application.findUnique({
        where: { id },
        include: {
          college: { select: { id: true, code: true } },
          course: { select: { id: true, code: true, totalSeats: true, filledSeats: true } },
          student: { select: { id: true, enrollmentNo: true } },
        },
      });

      if (!app) {
        throw Object.assign(new Error("Application not found"), { status: 404 });
      }
      assertCollegeAccess(ctx, app.collegeId);

      if (app.student || app.status === ApplicationStatus.CONFIRMED) {
        throw Object.assign(
          new Error(`Admission already confirmed (${app.student?.enrollmentNo ?? ""}).`),
          { status: 409 }
        );
      }

      if (app.status !== ApplicationStatus.APPROVED) {
        throw Object.assign(
          new Error("Application must be APPROVED before confirming admission."),
          { status: 400 }
        );
      }

      if (app.course.filledSeats >= app.course.totalSeats) {
        throw Object.assign(
          new Error("No seats available in this course. Increase seat capacity first."),
          { status: 409 }
        );
      }

      const existingCount = await tx.student.count({ where: { collegeId: app.collegeId } });
      const year = new Date().getFullYear();
      const enrollmentNo = `${app.college.code}-${year}-${String(existingCount + 1).padStart(4, "0")}`;

      const student = await tx.student.create({
        data: {
          collegeId: app.collegeId,
          applicationId: app.id,
          courseId: app.courseId,
          sessionId: app.sessionId,
          admissionSessionId: app.sessionId,
          currentYear: 1,
          currentSemester: "1st Year",
          agentId: app.agentId,
          enrollmentNo,
          fullName: app.applicantName,
          email: app.email,
          phone: app.phone,
          dob: app.dob,
          gender: app.gender,
          guardianName: app.guardianName,
          address: app.address,
          city: app.city,
          state: app.state,
          aadhaarEncrypted: app.aadhaarEncrypted,
          aadhaarLast4: app.aadhaarLast4,
          whatsappOptIn: app.whatsappOptIn,
        },
      });

      const autoFees = await assignYearFeesToStudentInTx(tx, {
        studentId: student.id,
        collegeId: app.collegeId,
        courseId: app.courseId,
        sessionId: app.sessionId,
        yearNumber: 1,
        isKarnatakaStudent: null,
      });

      await tx.document.updateMany({
        where: { applicationId: app.id },
        data: { studentId: student.id },
      });

      await tx.consentRecord.create({
        data: {
          collegeId: app.collegeId,
          studentId: student.id,
          purpose: "ADMISSION_PROCESSING_AND_ACADEMIC_RECORDS",
          policyVersion: app.consentPolicyVer ?? "v1.0",
          accepted: app.consentAccepted,
          ipAddress: ip,
        },
      });

      await tx.course.update({
        where: { id: app.courseId },
        data: { filledSeats: { increment: 1 } },
      });

      await tx.application.update({
        where: { id: app.id },
        data: { status: ApplicationStatus.CONFIRMED, confirmedAt: new Date() },
      });

      // Auto-accrue agent commission if application has an agent & matching rule
      let accruedCommission: number | null = null;
      if (app.agentId) {
        const commResult = await accrueAgentCommissionForStudent(tx, {
          studentId: student.id,
          collegeId: app.collegeId,
          courseId: app.courseId,
          sessionId: app.sessionId,
          agentId: app.agentId,
        });
        if (commResult.grossAmount && commResult.grossAmount > 0) {
          accruedCommission = commResult.grossAmount;
        }
      }

      return { student, accruedCommission, autoFees, collegeId: app.collegeId, appNo: app.applicationNo };
    });

    await writeAuditLog({
      ctx,
      collegeId: result.collegeId,
      module: "ADMISSIONS",
      action: "CONFIRM_ADMISSION",
      entityType: "Student",
      entityId: result.student.id,
      newValue: {
        applicationNo: result.appNo,
        enrollmentNo: result.student.enrollmentNo,
        accruedCommission: result.accruedCommission,
        year1FeeHeadsAssigned: result.autoFees.assignedCount,
      },
      ipAddress: ip,
    });

    return NextResponse.json(
      {
        data: {
          studentId: result.student.id,
          enrollmentNo: result.student.enrollmentNo,
          accruedCommission: result.accruedCommission,
          year1FeeHeadsAssigned: result.autoFees.assignedCount,
          year1FeeTotal: result.autoFees.totalNetAmount,
        },
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    if (err && typeof err === "object" && "status" in err && typeof err.status === "number") {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Confirmation failed" },
        { status: err.status }
      );
    }
    return handleApiError(err);
  }
}
