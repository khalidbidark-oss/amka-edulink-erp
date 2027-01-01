import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { LeadSource, LeadStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";
import { checkRateLimit } from "@/lib/rate-limit";
import { handleApiError } from "@/lib/api-response";
import { writeAuditLog } from "@/lib/audit";
import { signRegistrationReceiptToken } from "@/lib/registration-receipt-token";
import {
  detectProgramCategory,
  getProgramCategoryLabel,
} from "@/lib/registration-level";
import { getPublicSiteSettings } from "@/lib/site-settings";
import { ensureAgents2026Schema } from "@/lib/agents-schema-bootstrap";
import { ensureCentralIntakeCollege2026 } from "@/lib/org-bootstrap";

export const dynamic = "force-dynamic";

const scoreSchema = z.coerce
  .number({ invalid_type_error: "Enter a valid mark between 0 and 100" })
  .min(0, "Marks must be between 0 and 100")
  .max(100, "Marks cannot exceed 100");

const websiteRegistrationSchema = z.object({
  fullName: z.string().trim().min(2, "Please enter student name").max(120),
  fatherName: z.string().trim().min(2, "Please enter father name").max(120),
  motherName: z.string().trim().min(2, "Please enter mother name").max(120),
  dob: z.string().trim().min(1, "Please select date of birth"),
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
  tenthPercent: scoreSchema,
  englishMarks: scoreSchema,
  physicsMarks: scoreSchema,
  chemistryMarks: scoreSchema,
  biologyMarks: scoreSchema,
  neetRank: z.string().trim().max(40).optional().or(z.literal("")),
  aadhaarNumber: z
    .string()
    .trim()
    .transform((v) => v.replace(/\s|-/g, ""))
    .refine((v) => /^\d{12}$/.test(v), "Aadhaar number must be exactly 12 digits"),
  aadhaarAddress: z
    .string()
    .trim()
    .min(5, "Please enter full Aadhaar address")
    .max(500),
  courseId: z.string().trim().min(1, "Please select a preferred course"),
  referralCode: z.string().trim().max(40).optional().or(z.literal("")),
  notes: z.string().trim().max(600).optional().or(z.literal("")),
  // Honeypot anti-spam field — real users leave this empty
  companyWebsite: z.string().max(200).optional().or(z.literal("")),
});

function buildReferenceCode(leadId: string): string {
  const year = new Date().getFullYear();
  const short = leadId.replace(/[^a-zA-Z0-9]/g, "").slice(-6).toUpperCase();
  return `AMKA-${year}-${short || crypto.randomBytes(3).toString("hex").toUpperCase()}`;
}

export async function POST(req: NextRequest) {
  try {
    const siteSettings = await getPublicSiteSettings();
    if (!siteSettings.enableStudentRegistration) {
      return NextResponse.json(
        { error: "Online student registration is currently closed. Please contact our admission desk via WhatsApp or phone." },
        { status: 403 }
      );
    }

    const ip = await getRequestIp();
    const rate = await checkRateLimit(`public-register:${ip}`, 10, 300);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many registrations submitted. Please try again in a few minutes." },
        { status: 429 }
      );
    }

    const body = await req.json();
    const parsed = websiteRegistrationSchema.parse(body);

    // Honeypot check: silently acknowledge suspected bots without writing to DB
    if (parsed.companyWebsite && parsed.companyWebsite.trim().length > 0) {
      return NextResponse.json(
        {
          message: "Thank you! Your registration has been received.",
          referenceId: buildReferenceCode("botfilter"),
        },
        { status: 201 }
      );
    }

    const dobDate = new Date(`${parsed.dob}T00:00:00.000Z`);
    if (Number.isNaN(dobDate.getTime())) {
      return NextResponse.json({ error: "Please enter a valid date of birth." }, { status: 400 });
    }

    // Stage 1 Central Intake: Always land public registrations in AMKA EduLink first
    const centralCollegeId = await ensureCentralIntakeCollege2026();

    let course = centralCollegeId
      ? await db.course.findFirst({
          where: {
            collegeId: centralCollegeId,
            OR: [{ id: parsed.courseId }, { masterCourseId: parsed.courseId }],
            isActive: true,
          },
          select: {
            id: true,
            name: true,
            level: true,
            collegeId: true,
            college: {
              select: { id: true, name: true, code: true, contactPhone: true, isActive: true },
            },
          },
        })
      : null;

    if (!course) {
      course = await db.course.findFirst({
        where: {
          OR: [{ id: parsed.courseId }, { masterCourseId: parsed.courseId }],
          isActive: true,
          college: { isActive: true },
        },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          name: true,
          level: true,
          collegeId: true,
          college: {
            select: { id: true, name: true, code: true, contactPhone: true, isActive: true },
          },
        },
      });
    }

    if (!course) {
      // Allow registering interest even for a newly added Master Course before college mapping
      const mc = await db.masterCourse.findFirst({
        where: { id: parsed.courseId, isActive: true },
        select: { id: true, name: true, level: true },
      });
      if (!mc) {
        return NextResponse.json(
          { error: "Selected course is not currently available." },
          { status: 400 }
        );
      }
      const fallbackCollege = await db.college.findFirst({
        where: { isActive: true, ...(centralCollegeId ? { id: centralCollegeId } : {}) },
        orderBy: { name: "asc" },
        select: { id: true, name: true, code: true, contactPhone: true, isActive: true },
      });
      if (!fallbackCollege) {
        return NextResponse.json(
          { error: "No active college available right now." },
          { status: 400 }
        );
      }
      course = {
        id: "",
        name: mc.name,
        level: mc.level,
        collegeId: fallbackCollege.id,
        college: fallbackCollege,
      };
    }

    const intakeCollegeId = centralCollegeId ?? course.collegeId;

    // Strictly calculate 12th % from ONLY the 4 12th subjects (NEVER include 10th!)
    const totalFourSubjects =
      parsed.englishMarks +
      parsed.physicsMarks +
      parsed.chemistryMarks +
      parsed.biologyMarks;
    const twelfthPercent = Math.round((totalFourSubjects / 400) * 10000) / 100;
    const eligibilityStatus = twelfthPercent >= 50 ? "Eligible" : "Not Eligible";

    // Encrypt Aadhaar securely before persisting (never exposed publicly)
    const aadhaarEncrypted = encryptSecret(parsed.aadhaarNumber);
    const aadhaarLast4 = parsed.aadhaarNumber.slice(-4);

    // Optional agent referral code auto-tagging (?ref=AGT-0001)
    let referredAgent: { id: string; agentCode: string; agencyName: string } | null = null;
    if (parsed.referralCode && parsed.referralCode.trim().length >= 3) {
      await ensureAgents2026Schema().catch(() => undefined);
      const refCode = parsed.referralCode.trim();
      referredAgent = await db.agentProfile
        .findFirst({
          where: {
            status: "ACTIVE",
            isActive: true,
            OR: [
              { agentCode: { equals: refCode, mode: "insensitive" } },
              { referralSlug: { equals: refCode, mode: "insensitive" } },
            ],
          },
          select: { id: true, agentCode: true, agencyName: true },
        })
        .catch(() => null);
    }

    const summaryLines = [
      "Source: Website Registration",
      `Institution: AMKA EduLink (${course.college.name})`,
      `Course: ${course.name}`,
      ...(referredAgent
        ? [`Referred by Agent: ${referredAgent.agencyName} (${referredAgent.agentCode})`]
        : []),
      `Father: ${parsed.fatherName} | Mother: ${parsed.motherName}`,
      `10th %: ${parsed.tenthPercent}%`,
      `12th (E/P/C/B): ${parsed.englishMarks}/${parsed.physicsMarks}/${parsed.chemistryMarks}/${parsed.biologyMarks} -> ${twelfthPercent.toFixed(2)}% (${eligibilityStatus})`,
    ];
    if (parsed.neetRank) summaryLines.push(`NEET Rank: ${parsed.neetRank}`);
    if (parsed.notes) summaryLines.push(`Message: ${parsed.notes}`);

    const lead = await db.lead.create({
      data: {
        collegeId: intakeCollegeId,
        courseId: course.id || null,
        agentId: referredAgent?.id ?? null,
        approvalStatus: "PENDING_ALLOCATION",
        collegeAssigned: false,
        fullName: parsed.fullName,
        fatherName: parsed.fatherName,
        motherName: parsed.motherName,
        dob: dobDate,
        phone: parsed.phone,
        email: parsed.email || null,
        tenthPercent: parsed.tenthPercent,
        englishMarks: parsed.englishMarks,
        physicsMarks: parsed.physicsMarks,
        chemistryMarks: parsed.chemistryMarks,
        biologyMarks: parsed.biologyMarks,
        twelfthPercent,
        eligibilityStatus,
        neetRank: parsed.neetRank || null,
        aadhaarEncrypted,
        aadhaarLast4,
        aadhaarAddress: parsed.aadhaarAddress,
        source: referredAgent ? LeadSource.AGENT : LeadSource.WEBSITE,
        status: LeadStatus.NEW,
        notes: summaryLines.join("\n"),
      },
      select: {
        id: true,
        fullName: true,
        createdAt: true,
      },
    });

    const referenceId = buildReferenceCode(lead.id);
    await db.lead.update({
      where: { id: lead.id },
      data: { referenceNo: referenceId },
    });

    const receiptToken = signRegistrationReceiptToken(lead.id, referenceId);
    const receiptPdfUrl = `/api/public/registration-receipt?ref=${encodeURIComponent(referenceId)}&token=${encodeURIComponent(receiptToken)}`;
    const programCategory = detectProgramCategory(course.name, course.level);
    const programLevelLabel = getProgramCategoryLabel(programCategory);

    await writeAuditLog({
      collegeId: course.collegeId,
      module: "CRM",
      action: "WEBSITE_REGISTRATION",
      entityType: "Lead",
      entityId: lead.id,
      ipAddress: ip,
      newValue: {
        source: "Website Registration",
        referenceId,
        courseName: course.name,
        programCategory,
        twelfthPercent,
        eligibilityStatus,
        ...(referredAgent
          ? { referredByAgent: `${referredAgent.agencyName} (${referredAgent.agentCode})` }
          : {}),
      },
    });

    return NextResponse.json(
      {
        message: `Thank you, ${lead.fullName}! Your student registration for AMKA EduLink (${course.name}) has been received.`,
        referenceId,
        leadId: lead.id,
        receiptToken,
        receiptPdfUrl,
        programCategory,
        programLevelLabel,
        collegeName: "AMKA EduLink",
        collegePhone: course.college.contactPhone,
        courseName: course.name,
        twelfthPercent,
        eligibilityStatus,
        ...(referredAgent
          ? { referredByAgent: `${referredAgent.agencyName} (${referredAgent.agentCode})` }
          : {}),
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
