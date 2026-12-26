import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestIp } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { handleApiError } from "@/lib/api-response";
import { publicLeadSchema } from "@/lib/validators/phase2";
import { LeadSource, LeadStatus } from "@prisma/client";
import { writeAuditLog } from "@/lib/audit";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ collegeSlug: string }> }
) {
  try {
    const ip = await getRequestIp();
    const rate = await checkRateLimit(`public-lead:${ip}`, 10, 300);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many enquiries submitted. Please try again in a few minutes." },
        { status: 429 }
      );
    }

    const { collegeSlug } = await context.params;
    const college = await db.college.findUnique({
      where: { slug: collegeSlug },
      select: { id: true, name: true, code: true, isActive: true },
    });

    if (!college || !college.isActive) {
      return NextResponse.json({ error: "College not found or inactive." }, { status: 404 });
    }

    const body = await req.json();
    const parsed = publicLeadSchema.parse(body);

    if (parsed.courseId) {
      const course = await db.course.findFirst({
        where: { id: parsed.courseId, collegeId: college.id, isActive: true },
      });
      if (!course) {
        return NextResponse.json(
          { error: "Selected course is not available at this college." },
          { status: 400 }
        );
      }
    }

    const lead = await db.lead.create({
      data: {
        collegeId: college.id,
        courseId: parsed.courseId || null,
        fullName: parsed.fullName,
        phone: parsed.phone,
        email: parsed.email || null,
        city: parsed.city || null,
        state: parsed.state || null,
        source: LeadSource.WEBSITE,
        status: LeadStatus.NEW,
        notes: parsed.notes
          ? `${parsed.notes}\n[Data consent accepted via public portal]`
          : "[Data consent accepted via public portal]",
      },
      select: { id: true, fullName: true, status: true, createdAt: true },
    });

    await writeAuditLog({
      collegeId: college.id,
      module: "CRM",
      action: "PUBLIC_LEAD_CAPTURED",
      entityType: "Lead",
      entityId: lead.id,
      ipAddress: ip,
      newValue: { source: "WEBSITE", collegeCode: college.code },
    });

    return NextResponse.json(
      {
        message: `Thank you! Your enquiry has been received by ${college.name}. Our admission team will contact you shortly.`,
        referenceId: lead.id,
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
