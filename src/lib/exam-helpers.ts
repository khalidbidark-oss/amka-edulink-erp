export const EXAM_TYPE_LABELS: Record<string, string> = {
  INTERNAL_ASSESSMENT: "Internal Assessment",
  MODEL_PRE_UNIVERSITY: "Model / Pre-University",
  PRACTICAL_CLINICAL: "Practical / Clinical",
  UNIVERSITY_ANNUAL: "University Annual",
  SUPPLEMENTARY: "Supplementary / Backlog",
};

export const EXAM_STATUS_META: Record<string, { label: string; badgeClass: string }> = {
  DRAFT: { label: "Draft", badgeClass: "bg-slate-100 text-slate-700 border-slate-200" },
  SCHEDULED: { label: "Scheduled", badgeClass: "bg-blue-50 text-blue-800 border-blue-200" },
  MARKS_ENTRY: { label: "Marks Entry", badgeClass: "bg-amber-50 text-amber-800 border-amber-200" },
  PUBLISHED: { label: "Published", badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  LOCKED: { label: "Published & Locked", badgeClass: "bg-indigo-50 text-indigo-800 border-indigo-200" },
};

export const ELIGIBILITY_META: Record<string, { label: string; badgeClass: string }> = {
  ELIGIBLE: { label: "Eligible ✓", badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  ATTENDANCE_SHORTAGE: { label: "Attendance Shortage", badgeClass: "bg-red-50 text-red-700 border-red-200" },
  FEE_HOLD: { label: "Fee Hold", badgeClass: "bg-amber-50 text-amber-800 border-amber-200" },
  CONDONED_BY_SUPER_ADMIN: { label: "Condoned (Super Admin)", badgeClass: "bg-purple-50 text-purple-800 border-purple-200" },
};

export function computeLetterGradeAndPoints(
  pct: number,
  isAbsent = false
): { grade: string; division: string; points: number } {
  if (isAbsent) return { grade: "AB", division: "Absent", points: 0 };
  if (pct >= 75) return { grade: pct >= 90 ? "O" : "A+", division: "Distinction", points: pct >= 90 ? 10 : 9 };
  if (pct >= 60) return { grade: pct >= 70 ? "A" : "B+", division: "First Class", points: pct >= 70 ? 8 : 7 };
  if (pct >= 50) return { grade: "B", division: "Second Class", points: 6 };
  if (pct >= 40) return { grade: "C", division: "Pass", points: 5 };
  return { grade: "F", division: "Fail", points: 0 };
}

export function computeSubjectMarkOutcome(params: {
  theoryMarks: number | null;
  internalMarks: number | null;
  practicalMarks: number | null;
  theoryMax: number;
  theoryPass: number;
  internalMax: number;
  internalPass: number;
  practicalMax: number;
  practicalPass: number;
  isAbsent: boolean;
}): {
  totalObtained: number;
  totalMax: number;
  percentage: number;
  grade: string;
  resultStatus: "PASS" | "FAIL" | "ABSENT";
} {
  const totalMax = params.theoryMax + params.internalMax + params.practicalMax;
  if (params.isAbsent) {
    return { totalObtained: 0, totalMax, percentage: 0, grade: "AB", resultStatus: "ABSENT" };
  }
  const th = params.theoryMax > 0 ? Number(params.theoryMarks ?? 0) : 0;
  const intl = params.internalMax > 0 ? Number(params.internalMarks ?? 0) : 0;
  const pr = params.practicalMax > 0 ? Number(params.practicalMarks ?? 0) : 0;
  const totalObtained = Math.round((th + intl + pr) * 100) / 100;
  const totalPass = params.theoryPass + params.internalPass + params.practicalPass;
  const percentage = totalMax > 0 ? Math.round((totalObtained / totalMax) * 10000) / 100 : 0;

  const failedTheory = params.theoryMax > 0 && params.theoryPass > 0 && th < params.theoryPass;
  const failedInternal = params.internalMax > 0 && params.internalPass > 0 && intl < params.internalPass;
  const failedPractical = params.practicalMax > 0 && params.practicalPass > 0 && pr < params.practicalPass;
  const failedTotal = totalObtained < totalPass;

  const passed = !failedTheory && !failedInternal && !failedPractical && !failedTotal;
  const { grade } = computeLetterGradeAndPoints(percentage, false);

  return {
    totalObtained,
    totalMax,
    percentage,
    grade: passed ? grade : "F",
    resultStatus: passed ? "PASS" : "FAIL",
  };
}

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

export function numberToWordsMarksheet(n: number): string {
  const num = Math.round(n);
  if (num === 0) return "Zero";
  const convert = (x: number): string => {
    if (x < 20) return ONES[x];
    if (x < 100) return `${TENS[Math.floor(x / 10)]}${x % 10 ? " " + ONES[x % 10] : ""}`;
    if (x < 1000) return `${ONES[Math.floor(x / 100)]} Hundred${x % 100 ? " " + convert(x % 100) : ""}`;
    return `${convert(Math.floor(x / 1000))} Thousand${x % 1000 ? " " + convert(x % 1000) : ""}`;
  };
  return convert(num).trim();
}

export function buildResultWhatsAppText(params: {
  collegeName: string;
  examName: string;
  studentName: string;
  enrollmentNo: string;
  obtained: number;
  maxTotal: number;
  percentage: number;
  division: string;
  resultStatus: string;
  backlogCount: number;
}): string {
  return [
    `*${params.collegeName} — Official Exam Result*`,
    `Exam: ${params.examName}`,
    `Student: ${params.studentName} (${params.enrollmentNo})`,
    `Marks: ${params.obtained} / ${params.maxTotal} (${params.percentage.toFixed(2)}%)`,
    `Division: ${params.division}`,
    `Result: *${params.resultStatus.replace(/_/g, " ")}*${params.backlogCount > 0 ? ` (${params.backlogCount} backlog)` : ""}`,
  ].join("\n");
}
