export const BOOK_CATEGORY_LABELS: Record<string, string> = {
  TEXTBOOK: "Textbook",
  REFERENCE: "Reference Book",
  JOURNAL: "Journal / Periodical",
  E_BOOK: "E-Book",
  PROJECT_THESIS: "Project / Thesis",
  MAGAZINE: "Magazine",
};

export function formatCourseYearOption(year: number): string {
  if (!year || year === 0) return "Common / All Years";
  if (year === 1) return "1st Year";
  if (year === 2) return "2nd Year";
  if (year === 3) return "3rd Year";
  if (year === 4) return "4th Year";
  return `${year}th Year / Internship`;
}

export function deriveCourseDurationYears(course: {
  customDurationYears?: number | null;
  durationMonths?: number | null;
  masterCourse?: { durationYears?: number | null } | null;
} | null | undefined): number {
  if (!course) return 4;
  if (course.customDurationYears && course.customDurationYears > 0) return Math.min(6, course.customDurationYears);
  if (course.masterCourse?.durationYears && course.masterCourse.durationYears > 0) return Math.min(6, course.masterCourse.durationYears);
  if (course.durationMonths && course.durationMonths > 0) return Math.min(6, Math.max(1, Math.ceil(course.durationMonths / 12)));
  return 4;
}

export const MATERIAL_TYPE_LABELS: Record<string, string> = {
  PDF_NOTES: "PDF Notes",
  PPT_SLIDES: "PPT Slides",
  VIDEO_LINK: "Video Lecture",
  QUESTION_BANK: "Question Bank",
  CLINICAL_MANUAL: "Clinical Manual",
};

export const FINE_STATUS_META: Record<string, { label: string; badgeClass: string }> = {
  NONE: { label: "No Fine", badgeClass: "bg-slate-100 text-slate-600 border-slate-200" },
  PENDING: { label: "Fine Pending", badgeClass: "bg-red-50 text-red-700 border-red-200" },
  PAID: { label: "Paid ✓", badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  WAIVED_BY_SUPER_ADMIN: { label: "Waived (SA)", badgeClass: "bg-purple-50 text-purple-800 border-purple-200" },
};

export const NOTICE_PRIORITY_META: Record<string, { label: string; badgeClass: string }> = {
  NORMAL: { label: "Normal", badgeClass: "bg-slate-100 text-slate-700 border-slate-200" },
  IMPORTANT: { label: "Important", badgeClass: "bg-amber-50 text-amber-800 border-amber-200" },
  URGENT: { label: "Urgent", badgeClass: "bg-red-600 text-white border-red-700" },
};

export function buildOverdueLibraryWhatsAppText(params: {
  collegeName: string;
  borrowerName: string;
  bookTitle: string;
  accessionNo: string;
  dueDate: string;
  fineAmount: number;
}): string {
  return [
    `*${params.collegeName} — Library Return Reminder*`,
    `Dear ${params.borrowerName},`,
    `The following book is overdue for return:`,
    `Book: *${params.bookTitle}* (${params.accessionNo})`,
    `Due Date: ${params.dueDate}`,
    params.fineAmount > 0 ? `Accrued Fine: *₹${params.fineAmount}*` : "",
    `Please return or renew it at the Library Counter at the earliest.`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildNoticeWhatsAppText(params: {
  collegeName: string;
  title: string;
  message: string;
  priority: string;
}): string {
  return [
    `*${params.collegeName} — ${params.priority} NOTICE*`,
    `*${params.title}*`,
    params.message,
  ].join("\n");
}
