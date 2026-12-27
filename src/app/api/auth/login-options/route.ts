import { NextResponse } from "next/server";
import type { UserRole } from "@prisma/client";
import { db } from "@/lib/db";
import { ROLE_LABELS } from "@/lib/rbac";

export const dynamic = "force-dynamic";

const ROLE_SORT_ORDER: Record<string, number> = {
  SUPER_ADMIN: 0,
  COLLEGE_ADMIN: 1,
  ADMISSION_STAFF: 2,
  ACCOUNTANT: 3,
  TEACHER_STAFF: 4,
  LIBRARIAN: 5,
  HOSTEL_TRANSPORT_MANAGER: 6,
  AGENT: 7,
  STUDENT: 8,
};

/**
 * GET /api/auth/login-options
 * Privacy-safe public endpoint returning ONLY active users/roles marked
 * showInLoginDropdown = true. NEVER returns emails, phones, passwords, or IDs
 * beyond the opaque dropdown selector value.
 */
export async function GET() {
  try {
    const [modeSetting, users] = await Promise.all([
      db.siteSetting
        .findUnique({ where: { key: "login_dropdown_mode" }, select: { value: true } })
        .catch(() => null),
      db.user.findMany({
        where: {
          isActive: true,
          showInLoginDropdown: true,
        },
        select: {
          id: true,
          fullName: true,
          workTitle: true,
          role: true,
        },
        orderBy: [{ fullName: "asc" }],
      }),
    ]);

    const mode = modeSetting?.value === "ROLES" ? "ROLES" : "WORKERS";

    const sorted = [...users].sort((a, b) => {
      const ra = ROLE_SORT_ORDER[a.role] ?? 99;
      const rb = ROLE_SORT_ORDER[b.role] ?? 99;
      if (ra !== rb) return ra - rb;
      return a.fullName.localeCompare(b.fullName);
    });

    if (mode === "ROLES") {
      const counts = new Map<UserRole, number>();
      for (const u of sorted) {
        counts.set(u.role, (counts.get(u.role) ?? 0) + 1);
      }
      const options = Array.from(counts.entries())
        .sort((a, b) => (ROLE_SORT_ORDER[a[0]] ?? 99) - (ROLE_SORT_ORDER[b[0]] ?? 99))
        .map(([role, count]) => ({
          value: `role:${role}`,
          selectedUserId: null,
          role,
          label: role === "SUPER_ADMIN" ? "Super Admin HQ" : ROLE_LABELS[role] ?? role,
          groupLabel: "Active Assigned Roles",
          count,
        }));

      return NextResponse.json(
        { mode: "ROLES", options },
        { headers: { "Cache-Control": "no-store, max-age=0" } }
      );
    }

    const options = sorted.map((u) => {
      const roleLabel =
        u.role === "SUPER_ADMIN"
          ? "Super Admin HQ"
          : u.workTitle?.trim() || ROLE_LABELS[u.role] || u.role;
      return {
        value: `user:${u.id}`,
        selectedUserId: u.id,
        role: u.role,
        label: `${u.fullName} — ${roleLabel}`,
        groupLabel: u.role === "SUPER_ADMIN" ? "Headquarters" : ROLE_LABELS[u.role] ?? u.role,
      };
    });

    return NextResponse.json(
      { mode: "WORKERS", options },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (err) {
    console.error("[Login Options Error]", err);
    return NextResponse.json(
      { mode: "WORKERS", options: [] },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
