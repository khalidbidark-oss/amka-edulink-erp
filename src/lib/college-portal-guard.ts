import type { UserRole } from "@prisma/client";

export interface CollegePortalCandidate {
  role: UserRole;
  collegeId: string | null;
  college?: { isActive: boolean } | null;
}

export function validateCollegePortalUser(user: CollegePortalCandidate): {
  allowed: boolean;
  error?: string;
} {
  if (user.role === "AGENT") {
    return {
      allowed: false,
      error: "Agents must sign in via Agent Partner Login (/agent-login).",
    };
  }
  if (user.role === "STUDENT") {
    return {
      allowed: false,
      error: "Students must sign in via Student Portal Login (/student-login).",
    };
  }
  if (user.role === "SUPER_ADMIN" || !user.collegeId) {
    return {
      allowed: false,
      error: "HQ & Super Admin accounts must sign in via AMKA EduLink Staff Login (/login).",
    };
  }
  if (user.college && !user.college.isActive) {
    return {
      allowed: false,
      error: "Your college account is currently inactive. Please contact AMKA EduLink HQ.",
    };
  }
  return { allowed: true };
}
