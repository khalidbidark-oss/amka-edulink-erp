import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { ensureMasterRegistryPhase3Schema } from "@/lib/master-registry-bootstrap";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth();
    if (String(ctx.role).toUpperCase() !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden: Super Admin only" }, { status: 403 });
    }
    await ensureMasterRegistryPhase3Schema();

    const q = (req.nextUrl.searchParams.get("q") ?? "").trim();
    if (q.length < 2) {
      return NextResponse.json({ results: [] }, { headers: { "Cache-Control": "no-store" } });
    }

    const [orgs, colleges, campuses, courses, modules, users] = await Promise.all([
      db.organization.findMany({
        where: { OR: [{ name: { contains: q, mode: "insensitive" } }, { code: { contains: q, mode: "insensitive" } }] },
        select: { id: true, name: true, code: true },
        take: 5,
      }),
      db.college.findMany({
        where: { OR: [{ name: { contains: q, mode: "insensitive" } }, { code: { contains: q, mode: "insensitive" } }] },
        select: { id: true, name: true, code: true },
        take: 5,
      }),
      db.campus.findMany({
        where: { OR: [{ name: { contains: q, mode: "insensitive" } }, { code: { contains: q, mode: "insensitive" } }] },
        select: { id: true, name: true, code: true },
        take: 5,
      }),
      db.masterCourse.findMany({
        where: { OR: [{ name: { contains: q, mode: "insensitive" } }, { code: { contains: q, mode: "insensitive" } }] },
        select: { id: true, name: true, code: true },
        take: 5,
      }),
      db.moduleRegistry.findMany({
        where: { OR: [{ name: { contains: q, mode: "insensitive" } }, { code: { contains: q, mode: "insensitive" } }] },
        select: { id: true, name: true, code: true, route: true },
        take: 6,
      }),
      db.user.findMany({
        where: { OR: [{ fullName: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }] },
        select: { id: true, fullName: true, email: true, role: true },
        take: 6,
      }),
    ]);

    const results = [
      ...orgs.map((o) => ({ type: "Organization", label: `${o.name} (${o.code})`, href: "/organizations" })),
      ...colleges.map((c) => ({ type: "College", label: `${c.name} (${c.code})`, href: "/colleges" })),
      ...campuses.map((cp) => ({ type: "Campus", label: `${cp.name} (${cp.code})`, href: "/colleges" })),
      ...courses.map((cr) => ({ type: "Course", label: `${cr.name} (${cr.code})`, href: "/courses" })),
      ...modules.map((m) => ({ type: "Module", label: `${m.name} (${m.code})`, href: m.route })),
      ...users.map((u) => ({ type: "User", label: `${u.fullName} · ${u.role}`, href: "/users" })),
    ];

    return NextResponse.json({ results }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleApiError(error);
  }
}
