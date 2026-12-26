import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp, requirePermission } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { encryptSecret, maskAadhaar } from "@/lib/crypto";
import { assertCollegeAccess, assertRecordOwnership, TenantAccessError } from "@/lib/tenant";
import { applicationSchema, computeMeritScore } from "@/lib/validators/phase2";
import { ApplicationStatus } from "@prisma/client";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("admissions:read");
    const { id } = await context.params;

    const app = await db.application.findUnique({
      where: { id },
      include: {
        college: { select: { id: true, name: true, code: true } },
        course: { select: { id: true, name: true, code: true, totalSeats: true, filledSeats: true } },
        session: { select: { id: true, label: true } },
        agent: { select: { id: true, agentCode: true, agencyName: true } },
        student: { select: { id: true, enrollmentNo: true } },
        documents: {
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            docType: true,
            originalName: true,
            mimeType: true,
            sizeBytes: true,
            verificationStatus: true,
            rejectionReason: true,
            verifiedAt: true,
            createdAt: true,
          },
        },
      },
    });
    if (!app) return NextResponse.json({ error: "Application not found" }, { status: 404 });

    if (ctx.role === "STUDENT") {
      assertCollegeAccess(ctx, app.collegeId);
      if (app.email !== ctx.email && app.student?.id !== ctx.studentProfileId) {
        throw new TenantAccessError("Forbidden: you can only view your own application", 403);
      }
    } else {
      assertRecordOwnership(ctx, { collegeId: app.collegeId, agentId: app.agentId });
    }

    const { aadhaarEncrypted: _omit, ...safeApp } = app;
    void _omit;

    return NextResponse.json({
      data: { ...safeApp, aadhaarMasked: maskAadhaar(app.aadhaarLast4) },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requirePermission("admissions:write");
    const { id } = await context.params;
    const existing = await db.application.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Application not found" }, { status: 404 });

    if (ctx.role === "STUDENT") {
      assertCollegeAccess(ctx, existing.collegeId);
      if (existing.email !== ctx.email) {
        throw new TenantAccessError("Forbidden", 403);
      }
    } else {
      assertRecordOwnership(ctx, { collegeId: existing.collegeId, agentId: existing.agentId });
    }

    if (existing.status === ApplicationStatus.CONFIRMED) {
      return NextResponse.json(
        { error: "Confirmed applications cannot be modified." },
        { status: 409 }
      );
    }

    const body = await req.json();
    const parsed = applicationSchema.partial().parse(body);

    const tenthPercent =
      parsed.tenthPercent !== undefined
        ? parsed.tenthPercent
        : existing.tenthPercent
          ? Number(existing.tenthPercent)
          : null;
    const twelfthPercent =
      parsed.twelfthPercent !== undefined
        ? parsed.twelfthPercent
        : existing.twelfthPercent
          ? Number(existing.twelfthPercent)
          : null;
    const entranceScore =
      parsed.entranceScore !== undefined
        ? parsed.entranceScore
        : existing.entranceScore
          ? Number(existing.entranceScore)
          : null;

    const meritScore = computeMeritScore({ tenthPercent, twelfthPercent, entranceScore });

    if (parsed.submit && !(parsed.consentAccepted ?? existing.consentAccepted)) {
      return NextResponse.json(
        { error: "Data-use consent must be accepted before submitting." },
        { status: 400 }
      );
    }

    const updated = await db.application.update({
      where: { id },
      data: {
        ...(parsed.currentStep !== undefined ? { currentStep: parsed.currentStep } : {}),
        ...(parsed.applicantName !== undefined ? { applicantName: parsed.applicantName } : {}),
        ...(parsed.phone !== undefined ? { phone: parsed.phone } : {}),
        ...(parsed.dob !== undefined ? { dob: parsed.dob ? new Date(parsed.dob) : null } : {}),
        ...(parsed.gender !== undefined ? { gender: parsed.gender || null } : {}),
        ...(parsed.guardianName !== undefined ? { guardianName: parsed.guardianName || null } : {}),
        ...(parsed.address !== undefined ? { address: parsed.address || null } : {}),
        ...(parsed.city !== undefined ? { city: parsed.city || null } : {}),
        ...(parsed.state !== undefined ? { state: parsed.state || null } : {}),
        ...(parsed.pincode !== undefined ? { pincode: parsed.pincode || null } : {}),
        ...(parsed.category !== undefined ? { category: parsed.category || null } : {}),
        ...(parsed.aadhaar
          ? {
              aadhaarEncrypted: encryptSecret(parsed.aadhaar),
              aadhaarLast4: parsed.aadhaar.slice(-4),
            }
          : {}),
        ...(parsed.tenthBoard !== undefined ? { tenthBoard: parsed.tenthBoard || null } : {}),
        ...(parsed.tenthPercent !== undefined ? { tenthPercent: parsed.tenthPercent } : {}),
        ...(parsed.twelfthBoard !== undefined ? { twelfthBoard: parsed.twelfthBoard || null } : {}),
        ...(parsed.twelfthPercent !== undefined ? { twelfthPercent: parsed.twelfthPercent } : {}),
        ...(parsed.entranceScore !== undefined ? { entranceScore: parsed.entranceScore } : {}),
        meritScore,
        ...(parsed.consentAccepted !== undefined
          ? {
              consentAccepted: parsed.consentAccepted,
              consentPolicyVer: parsed.consentAccepted ? "v1.0" : null,
              consentAt: parsed.consentAccepted ? new Date() : null,
            }
          : {}),
        ...(parsed.whatsappOptIn !== undefined ? { whatsappOptIn: parsed.whatsappOptIn } : {}),
        ...(parsed.submit
          ? { status: ApplicationStatus.SUBMITTED, submittedAt: new Date(), currentStep: 4 }
          : {}),
      },
      select: {
        id: true,
        applicationNo: true,
        status: true,
        currentStep: true,
        aadhaarLast4: true,
        meritScore: true,
      },
    });

    await writeAuditLog({
      ctx,
      collegeId: existing.collegeId,
      module: "ADMISSIONS",
      action: parsed.submit ? "SUBMIT_APPLICATION" : "UPDATE_APPLICATION",
      entityType: "Application",
      entityId: id,
      newValue: { status: updated.status, currentStep: updated.currentStep },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json({
      data: { ...updated, aadhaarMasked: maskAadhaar(updated.aadhaarLast4) },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
