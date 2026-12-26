import { z } from "zod";
import {
  ApplicationStatus,
  CommissionCalcType,
  DocumentType,
  LeadSource,
  LeadStatus,
  VerificationStatus,
} from "@prisma/client";

export const leadSchema = z.object({
  collegeId: z.string().optional(),
  courseId: z.string().optional().nullable(),
  assignedUserId: z.string().optional().nullable(),
  agentId: z.string().optional().nullable(),
  fullName: z.string().trim().min(2, "Full name is required").max(120),
  phone: z
    .string()
    .trim()
    .regex(/^[+]?[0-9\s-]{10,15}$/, "Enter a valid phone number"),
  email: z.string().trim().toLowerCase().email().optional().or(z.literal("")),
  city: z.string().trim().max(80).optional().or(z.literal("")),
  state: z.string().trim().max(80).optional().or(z.literal("")),
  source: z.nativeEnum(LeadSource).default(LeadSource.WALK_IN),
  status: z.nativeEnum(LeadStatus).default(LeadStatus.NEW),
  notes: z.string().trim().max(1000).optional().or(z.literal("")),
  nextFollowUpAt: z.string().optional().nullable(),
});

export const publicLeadSchema = z.object({
  courseId: z.string().optional().nullable(),
  fullName: z.string().trim().min(2, "Full name is required").max(120),
  phone: z
    .string()
    .trim()
    .regex(/^[+]?[0-9\s-]{10,15}$/, "Enter a valid 10-digit phone number"),
  email: z.string().trim().toLowerCase().email("Valid email required").optional().or(z.literal("")),
  city: z.string().trim().max(80).optional().or(z.literal("")),
  state: z.string().trim().max(80).optional().or(z.literal("")),
  notes: z.string().trim().max(600).optional().or(z.literal("")),
  consentAccepted: z.literal(true, {
    errorMap: () => ({ message: "Please accept the data use consent notice." }),
  }),
});

export const followUpSchema = z.object({
  notes: z.string().trim().min(2, "Follow-up notes are required").max(1000),
  outcome: z.string().trim().max(160).optional().or(z.literal("")),
  scheduledAt: z.string().optional().nullable(),
  markStatus: z.nativeEnum(LeadStatus).optional(),
});

export const applicationSchema = z.object({
  collegeId: z.string().optional(),
  courseId: z.string().min(1, "Course is required"),
  sessionId: z.string().min(1, "Academic session is required"),
  leadId: z.string().optional().nullable(),
  agentId: z.string().optional().nullable(),
  currentStep: z.coerce.number().int().min(1).max(4).optional(),
  applicantName: z.string().trim().min(2, "Applicant name is required").max(120),
  email: z.string().trim().toLowerCase().email("Valid email is required"),
  phone: z
    .string()
    .trim()
    .regex(/^[+]?[0-9\s-]{10,15}$/, "Enter a valid phone number"),
  dob: z.string().optional().nullable(),
  gender: z.string().trim().max(30).optional().or(z.literal("")),
  guardianName: z.string().trim().max(120).optional().or(z.literal("")),
  address: z.string().trim().max(300).optional().or(z.literal("")),
  city: z.string().trim().max(80).optional().or(z.literal("")),
  state: z.string().trim().max(80).optional().or(z.literal("")),
  pincode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Pincode must be 6 digits")
    .optional()
    .or(z.literal("")),
  category: z.string().trim().max(40).optional().or(z.literal("")),
  aadhaar: z
    .string()
    .trim()
    .regex(/^\d{12}$/, "Aadhaar must be exactly 12 digits")
    .optional()
    .or(z.literal("")),
  tenthBoard: z.string().trim().max(80).optional().or(z.literal("")),
  tenthPercent: z.coerce.number().min(0).max(100).optional().nullable(),
  twelfthBoard: z.string().trim().max(80).optional().or(z.literal("")),
  twelfthPercent: z.coerce.number().min(0).max(100).optional().nullable(),
  entranceScore: z.coerce.number().min(0).max(1000).optional().nullable(),
  consentAccepted: z.boolean().optional(),
  whatsappOptIn: z.boolean().optional(),
  submit: z.boolean().optional(),
});

export const applicationReviewSchema = z.object({
  status: z.nativeEnum(ApplicationStatus),
  rejectionReason: z.string().trim().max(400).optional().or(z.literal("")),
});

export const documentVerifySchema = z.object({
  verificationStatus: z.nativeEnum(VerificationStatus),
  rejectionReason: z.string().trim().max(300).optional().or(z.literal("")),
});

export const documentTypeSchema = z.nativeEnum(DocumentType);

export const agentProfileUpdateSchema = z.object({
  agencyName: z.string().trim().min(2).max(140).optional(),
  city: z.string().trim().max(80).optional().or(z.literal("")),
  state: z.string().trim().max(80).optional().or(z.literal("")),
  panMasked: z.string().trim().max(20).optional().or(z.literal("")),
  bankAccountMasked: z.string().trim().max(30).optional().or(z.literal("")),
  isActive: z.boolean().optional(),
});

export const createAgentSchema = z.object({
  fullName: z.string().trim().min(2, "Full name required").max(120),
  email: z.string().trim().toLowerCase().email("Valid email required"),
  phone: z.string().trim().max(20).optional().or(z.literal("")),
  password: z.string().min(8, "Password must be at least 8 characters"),
  collegeId: z.string().optional(),
  agencyName: z.string().trim().min(2, "Agency name required").max(140),
  agentCode: z
    .string()
    .trim()
    .toUpperCase()
    .min(3)
    .max(30)
    .optional()
    .or(z.literal("")),
  city: z.string().trim().max(80).optional().or(z.literal("")),
  state: z.string().trim().max(80).optional().or(z.literal("")),
  panMasked: z.string().trim().max(20).optional().or(z.literal("")),
  bankAccountMasked: z.string().trim().max(30).optional().or(z.literal("")),
  enquiryId: z.string().trim().optional().or(z.literal("")),
  interestedCourseIds: z.array(z.string().trim().min(1)).optional(),
  interestedCourseNames: z.array(z.string().trim().min(1)).optional(),
});

export const commissionRuleSchema = z.object({
  collegeId: z.string().optional(),
  agentId: z.string().optional().nullable(),
  courseId: z.string().optional().nullable(),
  label: z.string().trim().min(2, "Label is required").max(120),
  calcType: z.nativeEnum(CommissionCalcType).default(CommissionCalcType.FIXED),
  value: z.coerce.number().positive("Value must be positive").max(1000000),
  isActive: z.boolean().optional(),
});

export const payoutSchema = z.object({
  referenceNo: z.string().trim().min(2, "Payment reference number is required").max(80),
  notes: z.string().trim().max(300).optional().or(z.literal("")),
});

export const meritComputeSchema = z.object({
  collegeId: z.string().optional(),
  courseId: z.string().min(1, "Course is required"),
  sessionId: z.string().min(1, "Academic session is required"),
});

/** Standard merit score formula: 30% 10th + 70% 12th (+ optional entrance weight). */
export function computeMeritScore(params: {
  tenthPercent?: number | null;
  twelfthPercent?: number | null;
  entranceScore?: number | null;
}): number | null {
  const t10 = params.tenthPercent ?? null;
  const t12 = params.twelfthPercent ?? null;
  const ent = params.entranceScore ?? null;
  if (t10 === null && t12 === null && ent === null) return null;
  const academic =
    t10 !== null && t12 !== null
      ? t10 * 0.3 + t12 * 0.7
      : t12 ?? t10 ?? 0;
  const score = ent !== null ? academic * 0.7 + Math.min(100, ent) * 0.3 : academic;
  return Math.round(score * 100) / 100;
}
