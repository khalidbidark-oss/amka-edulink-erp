import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { LeadSource, LeadStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { handleApiError } from "@/lib/api-response";
import { writeAuditLog } from "@/lib/audit";

const websiteRegistrationSchema = z.object({
  fullName: z.string().trim().min(2, "Please enter student full name").max(120),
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
  cityState: z.string().trim().max(120).optional().or(z.literal("")),
  collegeId: z.string().trim().min(1, "Please select a preferred college"),
  courseId: z.string().trim().optional().or(z.literal("")),
  qualification: z.string().trim().max(160).optional().or(z.literal("")),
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

    const college = await db.college.findFirst({
      where: { id: parsed.collegeId, isActive: true },
      select: { id: true, name: true, code: true, contactPhone: true },
    });

    if (!college) {
      return NextResponse.json(
        { error: "Selected college is not available right now." },
        { status: 400 }
      );
    }

    let selectedCourseName: string | null = null;
    if (parsed.courseId) {
      const course = await db.course.findFirst({
        where: { id: parsed.courseId, collegeId: college.id, isActive: true },
        select: { id: true, name: true },
      });
      if (!course) {
        return NextResponse.json(
          { error: "Selected course does not belong to the chosen college." },
          { status: 400 }
        );
      }
      selectedCourseName = course.name;
    }

    // Parse optional "City, State"
    const cityParts = (parsed.cityState ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const city = cityParts[0] || null;
    const state = cityParts.slice(1).join(", ") || null;

    const noteLines = ["Source: Website Registration"];
    if (parsed.qualification) noteLines.push(`Qualification: ${parsed.qualification}`);
    if (selectedCourseName) noteLines.push(`Preferred Course: ${selectedCourseName}`);
    if (parsed.notes) noteLines.push(`Message: ${parsed.notes}`);

    const lead = await db.lead.create({
      data: {
        collegeId: college.id,
        courseId: parsed.courseId || null,
        fullName: parsed.fullName,
        phone: parsed.phone,
        email: parsed.email || null,
        city,
        state,
        source: LeadSource.WEBSITE,
        status: LeadStatus.NEW,
        notes: noteLines.join("\n"),
      },
      select: {
        id: true,
        fullName: true,
        createdAt: true,
      },
    });

    const referenceId = buildReferenceCode(lead.id);

    await writeAuditLog({
      collegeId: college.id,
      module: "CRM",
      action: "WEBSITE_REGISTRATION",
      entityType: "Lead",
      entityId: lead.id,
      ipAddress: ip,
      newValue: {
        source: "Website Registration",
        referenceId,
        collegeCode: college.code,
        qualification: parsed.qualification || null,
      },
    });

    return NextResponse.json(
      {
        message: `Thank you, ${lead.fullName}! Your admission enquiry for ${college.name} has been received.`,
        referenceId,
        leadId: lead.id,
        collegeName: college.name,
        collegePhone: college.contactPhone,
        courseName: selectedCourseName,
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
