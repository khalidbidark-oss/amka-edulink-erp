import { z } from "zod";
import { CourseLevel, UserRole } from "@prisma/client";

export const loginSchema = z.object({
  email: z.string().trim().min(2, "Please enter your email or ID").optional(),
  identifier: z.string().trim().min(2, "Please enter your email or ID").optional(),
  password: z.string().min(6, "Password must be at least 6 characters"),
  portalScope: z.enum(["EDULINK", "AGENT", "STUDENT", "COLLEGE"]).optional().default("EDULINK"),
  portalRole: z
    .enum(["super_admin", "admin", "accountant", "admission_handler"])
    .optional(),
  selectedUserId: z.string().trim().optional().nullable(),
  selectedRole: z.nativeEnum(UserRole).optional().nullable(),
}).refine((d) => Boolean(d.identifier || d.email), {
  message: "Please enter your registered email or ID",
  path: ["email"],
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email("Please enter a valid email address"),
});

export const resetPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email("Please enter a valid email address"),
  otp: z.string().trim().regex(/^\d{6}$/, "OTP must be a 6-digit code"),
  newPassword: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .regex(/[A-Z]/, "Must contain at least one uppercase letter")
    .regex(/[0-9]/, "Must contain at least one number"),
});

export const universitySchema = z.object({
  name: z.string().trim().min(3, "University name is required").max(150),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(2, "Code is required")
    .max(24)
    .regex(/^[A-Z0-9_-]+$/, "Code may only contain letters, numbers, - and _"),
  city: z.string().trim().max(80).optional().or(z.literal("")),
  state: z.string().trim().min(2, "State is required").max(80),
  website: z
    .string()
    .trim()
    .url("Enter a valid URL (https://...)")
    .optional()
    .or(z.literal("")),
  isActive: z.boolean().optional(),
});

export const collegeSchema = z.object({
  universityId: z.string().min(1, "Affiliating university is required"),
  name: z.string().trim().min(3, "College name is required").max(180),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(2, "College code is required")
    .max(24)
    .regex(/^[A-Z0-9_-]+$/, "Code may only contain letters, numbers, - and _"),
  address: z.string().trim().max(250).optional().or(z.literal("")),
  city: z.string().trim().min(2, "City is required").max(80),
  state: z.string().trim().min(2, "State is required").max(80),
  pincode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Pincode must be 6 digits")
    .optional()
    .or(z.literal("")),
  contactEmail: z.string().trim().toLowerCase().email("Valid email is required"),
  contactPhone: z
    .string()
    .trim()
    .regex(/^[+]?[0-9\s-]{10,15}$/, "Enter a valid phone number"),
  website: z
    .string()
    .trim()
    .url("Enter a valid URL")
    .optional()
    .or(z.literal("")),
  isActive: z.boolean().optional(),
});

export const sessionSchema = z.object({
  collegeId: z.string().trim().optional().nullable(),
  label: z
    .string()
    .trim()
    .min(4, "Session label required (e.g., 2026-27)")
    .max(40),
  startDate: z.string().min(1, "Start date is required"),
  endDate: z.string().min(1, "End date is required"),
  status: z.enum(["CURRENT", "UPCOMING", "COMPLETED", "ARCHIVED"]).optional(),
  isCurrent: z.boolean().optional(),
  admissionsOpen: z.boolean().optional(),
  admissionStartDate: z.string().trim().optional().nullable().or(z.literal("")),
  admissionEndDate: z.string().trim().optional().nullable().or(z.literal("")),
  notes: z.string().trim().max(400).optional().nullable().or(z.literal("")),
  isActive: z.boolean().optional(),
});

export const courseSchema = z.object({
  collegeId: z.string().optional(),
  universityId: z.string().optional(),
  department: z.string().trim().min(2, "Department is required").max(100),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(2, "Course code is required")
    .max(24)
    .regex(/^[A-Z0-9_-]+$/, "Code may only contain letters, numbers, - and _"),
  name: z.string().trim().min(2, "Course name is required").max(160),
  level: z.nativeEnum(CourseLevel).default(CourseLevel.UG),
  durationMonths: z.coerce.number().int().min(1).max(120),
  totalSeats: z.coerce.number().int().min(1).max(5000),
  eligibility: z.string().trim().min(3, "Eligibility criteria is required").max(300),
  description: z.string().trim().max(600).optional().or(z.literal("")),
  isActive: z.boolean().optional(),
});

export const feeBreakdownItemSchema = z.object({
  head: z.string().trim().min(1, "Fee head name required").max(80),
  amount: z.coerce.number().min(0, "Amount cannot be negative").max(10000000),
  frequency: z.enum(["ONE_TIME", "ANNUAL", "SEMESTER", "MONTHLY"]).default("ANNUAL"),
});

export const feeStructureSchema = z.object({
  collegeId: z.string().optional(),
  courseId: z.string().min(1, "Course is required"),
  sessionId: z.string().min(1, "Academic session is required"),
  title: z.string().trim().min(2, "Title is required").max(120),
  installmentsCount: z.coerce.number().int().min(1).max(24).default(1),
  breakdown: z.array(feeBreakdownItemSchema).min(1, "At least one fee head is required"),
  notes: z.string().trim().max(400).optional().or(z.literal("")),
  isActive: z.boolean().optional(),
});

const moduleActionFlagSchema = z.object({
  view: z.boolean().default(true),
  create: z.boolean().default(true),
  edit: z.boolean().default(true),
});

export const createUserSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required").max(120),
  workTitle: z.string().trim().max(100).optional().or(z.literal("")),
  email: z.string().trim().toLowerCase().email("Valid email is required"),
  phone: z.string().trim().max(20).optional().or(z.literal("")),
  password: z.string().min(8, "Password must be at least 8 characters"),
  role: z.nativeEnum(UserRole),
  collegeId: z.string().optional().nullable(),
  assignedCollegeIds: z.array(z.string().trim().min(1)).optional(),
  department: z.string().trim().max(100).optional().or(z.literal("")),
  isActive: z.boolean().optional(),
  showInLoginDropdown: z.boolean().optional(),
  assignedModules: z.array(z.string().trim().min(1)).optional(),
  moduleActions: z.record(z.string(), moduleActionFlagSchema).optional(),
  agentCode: z.string().trim().max(30).optional().or(z.literal("")),
});

export const updateUserSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required").max(120).optional(),
  workTitle: z.string().trim().max(100).optional().nullable().or(z.literal("")),
  email: z.string().trim().toLowerCase().email("Valid email is required").optional(),
  phone: z.string().trim().max(20).optional().or(z.literal("")),
  role: z.nativeEnum(UserRole).optional(),
  collegeId: z.string().trim().optional().nullable(),
  assignedCollegeIds: z.array(z.string().trim().min(1)).optional(),
  department: z.string().trim().max(100).optional().or(z.literal("")),
  isActive: z.boolean().optional(),
  showInLoginDropdown: z.boolean().optional(),
  assignedModules: z.array(z.string().trim().min(1)).optional().nullable(),
  moduleActions: z.record(z.string(), moduleActionFlagSchema).optional().nullable(),
  newPassword: z.string().min(8, "Password must be at least 8 characters").optional().or(z.literal("")),
});
