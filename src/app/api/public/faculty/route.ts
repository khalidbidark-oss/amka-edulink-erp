import { NextRequest, NextResponse } from "next/server";
import { FacultyCategory, FacultyStatus } from "@prisma/client";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * GET /api/public/faculty
 * STRICT PRIVACY: Exposes ONLY active, website-published faculty profiles
 * with safe public academic fields. NEVER returns phone, email, address,
 * Aadhaar, PAN, bank details, or salary!
 */
export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const collegeId = sp.get("collegeId")?.trim() || null;
    const department = sp.get("department")?.trim() || null;
    const category = sp.get("category")?.trim() as FacultyCategory | null;
    const search = (sp.get("search") ?? "").trim();

    const rows = await db.staffProfile.findMany({
      where: {
        status: FacultyStatus.ACTIVE,
        showOnWebsite: true,
        isActive: true,
        ...(collegeId
          ? { OR: [{ collegeId }, { collegeId: null }] }
          : {}),
        ...(department ? { department: { equals: department, mode: "insensitive" } } : {}),
        ...(category && category in FacultyCategory ? { facultyCategory: category } : {}),
        ...(search
          ? {
              OR: [
                { fullName: { contains: search, mode: "insensitive" } },
                { designation: { contains: search, mode: "insensitive" } },
                { department: { contains: search, mode: "insensitive" } },
                { specialization: { contains: search, mode: "insensitive" } },
                { qualification: { contains: search, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      orderBy: [{ displayOrder: "asc" }, { fullName: "asc" }],
      select: {
        id: true,
        salutation: true,
        fullName: true,
        facultyCategory: true,
        designation: true,
        department: true,
        qualification: true,
        specialization: true,
        experienceYears: true,
        bio: true,
        displayOrder: true,
        photoKey: true,
        updatedAt: true,
        college: {
          select: { id: true, name: true, code: true },
        },
      },
    });

    const data = rows.map((r) => ({
      id: r.id,
      salutation: r.salutation,
      fullName: r.fullName,
      category: r.facultyCategory,
      designation: r.designation,
      department: r.department,
      qualification: r.qualification,
      specialization: r.specialization,
      experienceYears: r.experienceYears !== null ? Number(r.experienceYears) : null,
      bio: r.bio,
      displayOrder: r.displayOrder,
      collegeName: r.college?.name ?? "AMKA EduLink (All Colleges)",
      collegeCode: r.college?.code ?? "AMKA",
      collegeId: r.college?.id ?? null,
      photoUrl: r.photoKey ? `/api/faculty/${r.id}/photo?v=${r.updatedAt.getTime()}` : null,
    }));

    return NextResponse.json(
      { data, count: data.length },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (err) {
    console.error("[Public Faculty API Error]", err);
    return NextResponse.json({ data: [], count: 0 }, { status: 500 });
  }
}
