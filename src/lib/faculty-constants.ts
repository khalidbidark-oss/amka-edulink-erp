import type { FacultyCategory, FacultyStatus, Prisma } from "@prisma/client";
import { db } from "@/lib/db";

type TxClient = Prisma.TransactionClient | typeof db;

export const FACULTY_SALUTATIONS = ["Dr.", "Prof.", "Mr.", "Ms.", "Mrs."] as const;

export const FACULTY_CATEGORY_LABELS: Record<FacultyCategory, string> = {
  TEACHING: "Teaching Faculty",
  EXTERNAL_VISITING: "External / Visiting",
  NON_TEACHING: "Non-Teaching Staff",
};

export const FACULTY_STATUS_LABELS: Record<FacultyStatus, string> = {
  ACTIVE: "Active",
  ON_LEAVE: "On Leave",
  RESIGNED: "Resigned",
  INACTIVE: "Inactive",
};

export const FACULTY_DESIGNATIONS = [
  "Principal",
  "Vice Principal",
  "Professor",
  "Associate Professor",
  "Assistant Professor",
  "Lecturer",
  "Clinical Instructor / Tutor",
  "Visiting Specialist",
  "Librarian",
  "Lab Assistant",
  "Office Superintendent",
  "Accountant",
  "Clerk",
  "Warden",
  "Support Staff",
  "Other",
] as const;

export const FACULTY_DEPARTMENTS = [
  "Nursing",
  "Physiotherapy",
  "Allied Health Sciences",
  "Pharmacy",
  "Paramedical",
  "Medical / AYUSH",
  "Medical Surgical Nursing",
  "Community Health Nursing",
  "Anatomy & Physiology",
  "Radiology & Imaging",
  "Medical Lab Technology",
  "Renal Dialysis",
  "Administration",
  "Accounts & Finance",
  "Library",
  "Hostel & Transport",
  "Other (Custom)",
] as const;

export const EMPLOYMENT_TYPES = [
  "Full-Time",
  "Part-Time",
  "Visiting",
  "Contract",
] as const;

export const FACULTY_DOC_TYPES = [
  { value: "APPOINTMENT_LETTER", label: "Appointment Letter" },
  { value: "JOINING_LETTER", label: "Joining Letter" },
  { value: "DEGREE_CERTIFICATE", label: "UG / PG Degree Certificates" },
  { value: "COUNCIL_REGISTRATION", label: "Council Registration Certificate" },
  { value: "EXPERIENCE_CERTIFICATE", label: "Experience Certificate" },
  { value: "AADHAAR_PAN", label: "Aadhaar / PAN Copy" },
  { value: "RESUME_CV", label: "Resume / CV" },
  { value: "OTHER", label: "Other Document" },
] as const;

export async function generateNextEmployeeCode(tx: TxClient): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `FAC-${year}-`;
  const existing = await tx.staffProfile.findMany({
    select: { employeeCode: true },
  });
  let maxSeq = 0;
  for (const row of existing) {
    const m = row.employeeCode.match(/(\d+)$/);
    if (m && row.employeeCode.startsWith(prefix)) {
      const n = Number.parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, "0")}`;
}

export function formatFacultyFullName(
  salutation: string | null | undefined,
  fullName: string
): string {
  const name = fullName.trim();
  const sal = salutation?.trim();
  if (!sal) return name;
  if (name.toLowerCase().startsWith(sal.toLowerCase())) return name;
  return `${sal} ${name}`;
}
