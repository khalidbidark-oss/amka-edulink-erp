import { z } from "zod";
import { BorrowerType } from "@prisma/client";

export const examSchema = z.object({
  collegeId: z.string().optional(),
  courseId: z.string().min(1, "Course is required"),
  sessionId: z.string().min(1, "Session is required"),
  name: z.string().trim().min(3, "Exam name is required").max(120),
});

export const examScheduleSchema = z.object({
  subjectId: z.string().min(1, "Subject is required"),
  examDate: z.string().min(1, "Exam date is required"),
  startTime: z.string().min(4).max(10),
  endTime: z.string().min(4).max(10),
  roomNo: z.string().trim().min(1).max(40),
  maxMarks: z.coerce.number().positive().max(1000).default(100),
  passMarks: z.coerce.number().min(0).max(1000).default(40),
});

export const marksEntrySchema = z.object({
  scheduleId: z.string().min(1),
  entries: z
    .array(
      z.object({
        studentId: z.string().min(1),
        marksObtained: z.coerce.number().min(0).max(1000),
        isAbsent: z.boolean().default(false),
      })
    )
    .min(1),
});

export const libraryBookSchema = z.object({
  collegeId: z.string().optional(),
  department: z.string().trim().min(2).max(100),
  isbn: z.string().trim().max(30).optional().or(z.literal("")),
  title: z.string().trim().min(2).max(180),
  author: z.string().trim().min(2).max(140),
  publisher: z.string().trim().max(120).optional().or(z.literal("")),
  edition: z.string().trim().max(40).optional().or(z.literal("")),
  copiesCount: z.coerce.number().int().min(1).max(50).default(1),
  barcodePrefix: z.string().trim().toUpperCase().max(16).optional().or(z.literal("")),
});

export const issueBookSchema = z.object({
  barcode: z.string().trim().min(2, "Barcode is required"),
  borrowerType: z.nativeEnum(BorrowerType),
  borrowerId: z.string().min(1, "Select student or staff"),
  dueDate: z.string().min(1, "Due date is required"),
});

export const returnBookSchema = z.object({
  barcode: z.string().trim().min(2, "Barcode is required"),
  finePaid: z.boolean().optional(),
});

/** Computes Indian university letter grade from percentage. */
export function computeLetterGrade(percent: number, isAbsent = false): string {
  if (isAbsent) return "AB";
  if (percent >= 90) return "O";
  if (percent >= 80) return "A+";
  if (percent >= 70) return "A";
  if (percent >= 60) return "B+";
  if (percent >= 50) return "B";
  if (percent >= 40) return "C";
  return "F";
}

/** Computes overdue library fine at ₹5 per late day. */
export function computeLibraryFine(
  dueDate: Date,
  returnedAt: Date,
  ratePerDay = 5
): number {
  const dueUtc = Date.UTC(dueDate.getUTCFullYear(), dueDate.getUTCMonth(), dueDate.getUTCDate());
  const retUtc = Date.UTC(returnedAt.getUTCFullYear(), returnedAt.getUTCMonth(), returnedAt.getUTCDate());
  const diffDays = Math.floor((retUtc - dueUtc) / (24 * 60 * 60 * 1000));
  return diffDays > 0 ? diffDays * ratePerDay : 0;
}
