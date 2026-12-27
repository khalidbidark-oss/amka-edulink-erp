import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { AgentEnquiryStatus, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getRequestIp } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { handleApiError } from "@/lib/api-response";
import { writeAuditLog } from "@/lib/audit";
import { getPublicSiteSettings } from "@/lib/site-settings";

const agentEnquirySchema = z.object({
  fullName: z.string().trim().min(2, "Please enter agent full name").max(120),
  agencyName: z.string().trim().min(2, "Please enter agency / consultancy name").max(140),
  phone: z
    .string()
    .trim()
    .transform((v) => {
      const digits = v.replace(/\D/g, "");
      if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
      if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
      return digits;
    })
    .refine(
      (v) => /^[6-9]\d{9}$/.test(v),
      "Enter a valid 10-digit Indian mobile / WhatsApp number"
    ),
  email: z.string().trim().toLowerCase().email("Please enter a valid email address"),
  cityState: z
    .string()
    .trim()
    .min(3, "Please enter your city / district and state")
    .max(140),
  courseIds: z
    .array(z.string().trim().min(1))
    .min(1, "Please select at least one course you can bring admissions for"),
  experienceIntake: z.string().trim().max(200).optional().or(z.literal("")),
  notes: z.string().trim().max(800).optional().or(z.literal("")),
  // Honeypot anti-spam field — real users leave this empty
  companyWebsite: z.string().max(200).optional().or(z.literal("")),
});

async function generateNextEnquiryRef(tx: Prisma.TransactionClient): Promise<string> {
  const rows = await tx.agentEnquiry.findMany({ select: { referenceNo: true } });
  let maxNum = 0;
  const regex = /^AGQ-(\d+)$/i;
  for (const row of rows) {
    const match = row.referenceNo?.match(regex);
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `AGQ-${String(maxNum + 1).padStart(4, "0")}`;
}

export async function POST(req: NextRequest) {
  try {
    const siteSettings = await getPublicSiteSettings();
    if (!siteSettings.enableAgentRegistration) {
      return NextResponse.json(
        { error: "Online agent registration is currently closed. Please contact our office directly." },
        { status: 403 }
      );
    }

    const ip = await getRequestIp();
    const rate = await checkRateLimit(`public-agent-enquiry:${ip}`, 10, 300);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many enquiries submitted. Please try again in a few minutes." },
        { status: 429 }
      );
    }

    const body = await req.json();
    const parsed = agentEnquirySchema.parse(body);

    // Honeypot check: silently acknowledge bots without writing to DB
    if (parsed.companyWebsite && parsed.companyWebsite.trim().length > 0) {
      return NextResponse.json(
        {
          message: "Thank you! Your partner enquiry has been received.",
          referenceId: "AGQ-0000",
        },
        { status: 201 }
      );
    }

    // Validate selected courseIds against active MasterCourse catalog AND legacy Course rows
    const uniqueRequestedIds = Array.from(new Set(parsed.courseIds));
    const [dbMasters, dbCourses] = await Promise.all([
      db.masterCourse.findMany({
        where: { id: { in: uniqueRequestedIds }, isActive: true },
        select: { id: true, name: true },
      }),
      db.course.findMany({
        where: {
          OR: [
            { id: { in: uniqueRequestedIds } },
            { masterCourseId: { in: uniqueRequestedIds } },
          ],
          isActive: true,
          college: { isActive: true },
        },
        select: { id: true, name: true },
      }),
    ]);

    const combinedCourses = [...dbMasters, ...dbCourses];
    if (combinedCourses.length === 0) {
      return NextResponse.json(
        { error: "Selected courses are not currently available. Please refresh and select again." },
        { status: 400 }
      );
    }

    const seenNames = new Set<string>();
    const courseIds: string[] = [];
    const courseNames: string[] = [];
    for (const c of combinedCourses) {
      const key = c.name.trim().toLowerCase().replace(/\s+/g, " ");
      if (seenNames.has(key)) continue;
      seenNames.add(key);
      courseIds.push(c.id);
      courseNames.push(c.name.trim());
    }

    let created: { id: string; referenceNo: string; fullName: string; agencyName: string } | null = null;
    for (let attempt = 1; attempt <= 5; attempt++) {
      try {
        created = await db.$transaction(async (tx) => {
          const referenceNo = await generateNextEnquiryRef(tx);
          return tx.agentEnquiry.create({
            data: {
              referenceNo,
              fullName: parsed.fullName,
              agencyName: parsed.agencyName,
              phone: parsed.phone,
              email: parsed.email,
              cityState: parsed.cityState,
              courseIds,
              courseNames,
              experienceIntake: parsed.experienceIntake || null,
              notes: parsed.notes || null,
              status: AgentEnquiryStatus.PENDING,
            },
            select: {
              id: true,
              referenceNo: true,
              fullName: true,
              agencyName: true,
            },
          });
        });
        break;
      } catch (err) {
        const isCollision =
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === "P2002" &&
          String((err.meta as { target?: unknown })?.target ?? "").includes("referenceNo");
        if (isCollision && attempt < 5) continue;
        throw err;
      }
    }

    if (!created) {
      return NextResponse.json(
        { error: "Could not allocate a reference number. Please try again." },
        { status: 500 }
      );
    }

    const contactCollege = await db.college.findFirst({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: { contactPhone: true },
    });

    await writeAuditLog({
      module: "AGENTS",
      action: "AGENT_ENQUIRY_SUBMITTED",
      entityType: "AgentEnquiry",
      entityId: created.id,
      ipAddress: ip,
      newValue: {
        referenceNo: created.referenceNo,
        agencyName: created.agencyName,
        coursesCount: courseNames.length,
      },
    });

    return NextResponse.json(
      {
        message: `Thank you, ${created.fullName}! Your partner registration request for ${created.agencyName} has been received.`,
        referenceId: created.referenceNo,
        enquiryId: created.id,
        agencyName: created.agencyName,
        courseNames,
        contactPhone: contactCollege?.contactPhone ?? null,
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
