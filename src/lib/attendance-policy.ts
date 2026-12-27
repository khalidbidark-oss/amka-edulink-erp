import type { AttendanceStatus } from "@prisma/client";
import { db } from "@/lib/db";

export type AttendanceEntryMode = "SUPER_ADMIN_ONLY" | "ALLOW_INITIAL_STUDENT_SUBMIT";

export const ATTENDANCE_POLICY_KEY = "attendance_entry_mode";

export const ATTENDANCE_STATUS_META: Record<
  AttendanceStatus,
  { short: string; label: string; variant: "success" | "danger" | "warning" | "info" | "muted" }
> = {
  PRESENT: { short: "P", label: "Present", variant: "success" },
  ABSENT: { short: "A", label: "Absent", variant: "danger" },
  LATE: { short: "L", label: "Late", variant: "warning" },
  HALF_DAY: { short: "HD", label: "Half Day", variant: "warning" },
  LEAVE: { short: "LV", label: "Leave", variant: "info" },
  HOLIDAY: { short: "H", label: "Holiday", variant: "muted" },
};

export function isSuperAdminRole(role: string | null | undefined): boolean {
  return String(role ?? "").trim().toUpperCase() === "SUPER_ADMIN";
}

export async function getAttendanceEntryMode(): Promise<AttendanceEntryMode> {
  try {
    const setting = await db.siteSetting.findUnique({
      where: { key: ATTENDANCE_POLICY_KEY },
      select: { value: true },
    });
    if (setting?.value === "ALLOW_INITIAL_STUDENT_SUBMIT") {
      return "ALLOW_INITIAL_STUDENT_SUBMIT";
    }
    return "SUPER_ADMIN_ONLY";
  } catch {
    return "SUPER_ADMIN_ONLY";
  }
}
