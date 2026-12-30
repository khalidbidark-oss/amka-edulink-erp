import { NextResponse } from "next/server";
import type { UserRole } from "@prisma/client";
import { db } from "@/lib/db";
import { ROLE_LABELS } from "@/lib/rbac";
import { PORTAL_ROLES } from "@/lib/auth-portal";

export const dynamic = "force-dynamic";

const ROLE_SORT_ORDER: Record<string, number> = {
  SUPER_ADMIN: 0,
  COLLEGE_ADMIN: 1,
  ADMISSION_STAFF: 2,
  ACCOUNTANT: 3,
  AGENT: 4,
  TEACHER_STAFF: 5,
  LIBRARIAN: 6,
  HOSTEL_TRANSPORT_MANAGER: 7,
  STUDENT: 8,
};

/**
 * GET /api/auth/login-options
 * Privacy-safe Single Source of Truth endpoint returning ONLY active users/roles
 * marked showInLoginDropdown = true (including active AGENT accounts).
 * NEVER returns emails, phones, passwords, or PII.
 */
export async function GET() {
  try {
    const [modeSetting, rawUsers] = await Promise.all([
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
          agentProfile: {
            select: {
              agentCode: true,
              agencyName: true,
              status: true,
              isActive: true,
            },
          },
        },
        orderBy: [{ fullName: "asc" }],
      }),
    ]);

    // Filter out suspended/inactive Agent profiles
    const users = rawUsers.filter((u) => {
      if (u.role === "AGENT") {
        if (!u.agentProfile) return false;
        return u.agentProfile.isActive && u.agentProfile.status === "ACTIVE";
      }
      return true;
    });

    const mode = modeSetting?.value === "ROLES" ? "ROLES" : "WORKERS";

    const sorted = [...users].sort((a, b) => {
      const ra = ROLE_SORT_ORDER[a.role] ?? 99;
      const rb = ROLE_SORT_ORDER[b.role] ?? 99;
      if (ra !== rb) return ra - rb;
      return a.fullName.localeCompare(b.fullName);
    });

    // Build dynamic active_roles for Public Website Login dropdown & role-picker UI
    const presentDbRoles = new Set<UserRole>(sorted.map((u) => u.role));
    const activeRoles = PORTAL_ROLES.filter(
      (pr) => pr.key === "super_admin" || pr.allowedDbRoles.some((r) => presentDbRoles.has(r))
    ).map((pr) => ({
      key: pr.key,
      role: pr.dbRole,
      label: pr.label,
      description: pr.description,
    }));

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
          label:
            role === "SUPER_ADMIN"
              ? "Super Admin HQ"
              : role === "AGENT"
                ? "Agent Partner (AMKA EduLink HQ)"
                : ROLE_LABELS[role] ?? role,
          groupLabel: role === "AGENT" ? "Partner Agents (AMKA EduLink HQ)" : "Active Assigned Roles",
          count,
        }));

      return NextResponse.json(
        { mode: "ROLES", options, accounts: options, active_roles: activeRoles },
        { headers: { "Cache-Control": "no-store, max-age=0" } }
      );
    }

    const options = sorted.map((u) => {
      if (u.role === "AGENT" && u.agentProfile) {
        return {
          value: `user:${u.id}`,
          selectedUserId: u.id,
          role: u.role,
          label: `${u.agentProfile.agencyName} (${u.fullName}) — Agent · ${u.agentProfile.agentCode}`,
          groupLabel: "Partner Agents (AMKA EduLink HQ)",
        };
      }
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
      { mode: "WORKERS", options, accounts: options, active_roles: activeRoles },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (err) {
    console.error("[Login Options Error]", err);
    return NextResponse.json(
      { mode: "WORKERS", options: [], accounts: [], active_roles: [] },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
