import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { handleApiError, parsePagination } from "@/lib/api-response";
import { maskAadhaar } from "@/lib/crypto";
import { buildAgentScopedWhere } from "@/lib/tenant";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("students:read");
    const { searchParams } = req.nextUrl;
    const { page, limit, skip, search } = parsePagination(searchParams);
    const requestedCollegeId = searchParams.get("collegeId");
    const courseId = searchParams.get("courseId");

    const baseWhere = buildAgentScopedWhere(ctx, requestedCollegeId);
    const where = {
      ...baseWhere,
      ...(ctx.role === "STUDENT" ? { id: ctx.studentProfileId ?? "__none__" } : {}),
      ...(courseId ? { courseId } : {}),
      ...(search
        ? {
            OR: [
              { fullName: { contains: search, mode: "insensitive" as const } },
              { enrollmentNo: { contains: search, mode: "insensitive" as const } },
              { email: { contains: search, mode: "insensitive" as const } },
              { phone: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      db.student.findMany({
        where,
        skip,
        take: limit,
        orderBy: { admittedAt: "desc" },
        select: {
          id: true,
          enrollmentNo: true,
          rollNo: true,
          fullName: true,
          email: true,
          phone: true,
          city: true,
          state: true,
          aadhaarLast4: true, // NEVER expose aadhaarEncrypted
          whatsappOptIn: true,
          status: true,
          admittedAt: true,
          college: { select: { id: true, name: true, code: true } },
          course: { select: { id: true, name: true, code: true } },
          session: { select: { id: true, label: true } },
          agent: { select: { id: true, agentCode: true, agencyName: true } },
          consentRecords: {
            orderBy: { acceptedAt: "desc" },
            take: 1,
            select: { purpose: true, policyVersion: true, accepted: true, acceptedAt: true },
          },
          _count: { select: { documents: true } },
        },
      }),
      db.student.count({ where }),
    ]);

    const data = rows.map((r) => ({
      ...r,
      aadhaarMasked: maskAadhaar(r.aadhaarLast4),
    }));

    return NextResponse.json({
      data,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
