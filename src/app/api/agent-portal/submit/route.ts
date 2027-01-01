import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { LeadSource, LeadStatus } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getRequestIp } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { encryptSecret } from "@/lib/crypto";
import { handleApiError } from "@/lib/api-response";
import { requireAgentSession } from "@/lib/agent-portal-auth";
import { ensureAgentFixedRates2026Schema, resolveEffectiveFixedRate } from "@/lib/agent-fixed-rates";
import { ensureCentralIntakeCollege2026 } from "@/lib/org-bootstrap";
import {
  getAgentAllowedCollegeIds,
  normalizeIndianPhone,
} from "@/lib/agent-commission-engine";

export const dynamic = "force-dynamic";

const agentSubmitStudentSchema = z.object({
  collegeId: z.string().trim().optional().nullable(),
  sessionId: z.string().trim().min(1, "Please select an Academic Session"),
  department: z.string().trim().optional().or(z.literal("")),
  masterCourseId: z.string().trim().optional().or(z.literal("")),
  courseId: z.string().trim().optional().or(z.literal("")),
  admissionYear: z.coerce.number().int().min(1).max(6).default(1),
  fullName: z.string().trim().min(2, "Student full name is required").max(120),
  fatherName: z.string().trim().max(120).optional().or(z.literal("")),
  motherName: z.string().trim().max(120).optional().or(z.literal("")),
  dob: z.string().trim().optional().or(z.literal("")),
  phone: z
    .string()
    .trim()
    .regex(/^[+]?[0-9\s-]{10,15}$/, "Enter a valid 10-digit mobile / WhatsApp number"),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Enter a valid email address")
    .optional()
    .or(z.literal("")),
  tenthPercent: z.coerce.number().min(0).max(100).optional().nullable(),
  englishMarks: z.coerce.number().min(0).max(100).optional().nullable(),
  physicsMarks: z.coerce.number().min(0).max(100).optional().nullable(),
  chemistryMarks: z.coerce.number().min(0).max(100).optional().nullable(),
  biologyMarks: z.coerce.number().min(0).max(100).optional().nullable(),
  twelfthPercent: z.coerce.number().min(0).max(100).optional().nullable(),
  neetRank: z.string().trim().max(40).optional().or(z.literal("")),
  aadhaarNumber: z
    .string()
    .trim()
    .transform((v) => v.replace(/\D/g, ""))
    .refine((v) => v === "" || /^\d{12}$/.test(v), "Aadhaar must be exactly 12 digits")
    .optional()
    .or(z.literal("")),
  aadhaarAddress: z.string().trim().max(500).optional().or(z.literal("")),
  city: z.string().trim().max(80).optional().or(z.literal("")),
  state: z.string().trim().max(80).optional().or(z.literal("")),
  agentQuotedStudentFee: z.coerce.number().min(0).optional().nullable(),
  agentFeePackageNotes: z.string().trim().max(300).optional().or(z.literal("")),
  notes: z.string().trim().max(600).optional().or(z.literal("")),
});

export async function POST(req: NextRequest) {
  try {
    const { ctx, agent } = await requireAgentSession();
    const body = await req.json();
    const parsed = agentSubmitStudentSchema.parse(body);

    const masterCourse = parsed.masterCourseId
      ? await db.masterCourse.findUnique({
          where: { id: parsed.masterCourseId },
          select: { id: true, name: true, code: true, department: true },
        })
      : null;

    if (!masterCourse && !parsed.courseId) {
      return NextResponse.json(
        { error: "Please select a Course." },
        { status: 400 }
      );
    }

    // DUPLICATE DISPUTE GUARD: Check normalized 10-digit phone across leads & students
    const normPhone = normalizeIndianPhone(parsed.phone);
    const aadhaarLast4 =
      parsed.aadhaarNumber && parsed.aadhaarNumber.length === 12
        ? parsed.aadhaarNumber.slice(-4)
        : null;

    const [dupLead, dupStudent] = await Promise.all([
      db.lead.findFirst({
        where: { phone: { endsWith: normPhone } },
        select: { id: true, fullName: true, referenceNo: true, agentId: true },
      }),
      db.student.findFirst({
        where: { phone: { endsWith: normPhone } },
        select: { id: true, fullName: true, enrollmentNo: true, agentId: true },
      }),
    ]);

    if (dupStudent || dupLead) {
      return NextResponse.json(
        {
          error:
            "This student mobile number is already registered in AMKA EduLink.",
          code: "DUPLICATE_STUDENT",
        },
        { status: 409 }
      );
    }

    const eligibilityStatus =
      parsed.twelfthPercent !== null && parsed.twelfthPercent !== undefined
        ? parsed.twelfthPercent >= 50
          ? "Eligible"
          : "Not Eligible"
        : null;

    await ensureAgentFixedRates2026Schema();
    const centralCollegeId = await ensureCentralIntakeCollege2026();
    const centralCourse =
      centralCollegeId && masterCourse?.id
        ? await db.course.findFirst({
            where: { collegeId: centralCollegeId, masterCourseId: masterCourse.id, isActive: true },
            select: { id: true },
          })
        : null;

    const aadhaarEncrypted =
      parsed.aadhaarNumber && parsed.aadhaarNumber.length === 12
        ? encryptSecret(parsed.aadhaarNumber)
        : null;

    const resolvedRate = masterCourse?.id
      ? await resolveEffectiveFixedRate({
          agentId: agent.id,
          masterCourseId: masterCourse.id,
          academicSessionId: parsed.sessionId || null,
        })
      : null;

    const lead = await db.lead.create({
      data: {
        collegeId: centralCollegeId ?? null,
        courseId: centralCourse?.id ?? null,
        masterCourseId: masterCourse?.id ?? null,
        department: parsed.department || masterCourse?.department || null,
        admissionYear: parsed.admissionYear || 1,
        sessionId: parsed.sessionId || null,
        agentId: agent.id, // STRICTLY from authenticated session!
        agentQuotedStudentFee: parsed.agentQuotedStudentFee ?? null,
        amkaFixedNetRate: resolvedRate ? Number(resolvedRate.year1FixedRateInr) : null,
        agentFeePackageNotes: parsed.agentFeePackageNotes || null,
        fullName: parsed.fullName,
        fatherName: parsed.fatherName || null,
        motherName: parsed.motherName || null,
        dob: parsed.dob ? new Date(parsed.dob) : null,
        phone: parsed.phone,
        email: parsed.email || null,
        tenthPercent: parsed.tenthPercent ?? null,
        englishMarks: parsed.englishMarks ?? null,
        physicsMarks: parsed.physicsMarks ?? null,
        chemistryMarks: parsed.chemistryMarks ?? null,
        biologyMarks: parsed.biologyMarks ?? null,
        twelfthPercent: parsed.twelfthPercent ?? null,
        eligibilityStatus,
        neetRank: parsed.neetRank || null,
        aadhaarEncrypted,
        aadhaarLast4,
        aadhaarAddress: parsed.aadhaarAddress || null,
        city: parsed.city || null,
        state: parsed.state || null,
        source: LeadSource.AGENT,
        status: LeadStatus.NEW,
        approvalStatus: "PENDING_COLLEGE_ASSIGNMENT",
        collegeAssigned: false,
        notes: [
          `Submitted to AMKA EduLink HQ by ${agent.agencyName} (${agent.agentCode})`,
          parsed.notes || null,
        ]
          .filter(Boolean)
          .join("\n"),
      },
      select: { id: true, fullName: true, createdAt: true },
    });

    const year = new Date().getFullYear();
    const short = lead.id.replace(/[^a-zA-Z0-9]/g, "").slice(-6).toUpperCase();
    const referenceNo = `AMKA-${year}-${short || crypto.randomBytes(3).toString("hex").toUpperCase()}`;

    await db.lead.update({
      where: { id: lead.id },
      data: { referenceNo },
    });

    await writeAuditLog({
      ctx,
      collegeId: null,
      module: "AGENT_PORTAL",
      action: "AGENT_SUBMIT_STUDENT",
      entityType: "Lead",
      entityId: lead.id,
      newValue: {
        referenceNo,
        agentCode: agent.agentCode,
        agencyName: agent.agencyName,
        studentName: parsed.fullName,
        department: parsed.department || masterCourse?.department || null,
        courseName: masterCourse?.name ?? null,
      },
      ipAddress: await getRequestIp(),
    });

    return NextResponse.json(
      {
        data: {
          id: lead.id,
          referenceNo,
          fullName: lead.fullName,
          courseName: masterCourse?.name ?? null,
          department: parsed.department || masterCourse?.department || null,
          eligibilityStatus,
          message: `Submitted to AMKA EduLink HQ (${referenceNo}) — Pending College Assignment.`,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
