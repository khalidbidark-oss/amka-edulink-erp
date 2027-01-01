/**
 * Shared SSOT Course & College Filter Resolver
 * Deduplicates mapped college courses when "All Colleges" is selected,
 * and filters strictly to the selected college's mapped courses when a specific
 * college is selected.
 */

export interface ResolvableCourseOption {
  id: string;
  college_id: string;
  master_course_id: string | null;
  full_course_name: string;
  name: string;
  course_code: string;
  code: string;
  department: string;
  program_level: string;
  duration_years: number;
  duration_label: string;
  intake_seats: number;
  available_years: Array<{ year: number; label: string }>;
}

export function getCourseDedupeKey(course: {
  master_course_id?: string | null;
  course_code?: string | null;
  code?: string | null;
  name?: string | null;
}): string {
  if (course.master_course_id && course.master_course_id.trim()) {
    return `mc:${course.master_course_id.trim()}`;
  }
  const code = (course.course_code || course.code || "").trim().toUpperCase();
  if (code) return `code:${code}`;
  return `name:${(course.name || "").trim().toUpperCase()}`;
}

export function deduplicateCollegeCourses<T extends ResolvableCourseOption>(
  courses: T[],
  collegeId?: string | null,
  department?: string | null
): T[] {
  let list = courses;
  if (collegeId && collegeId !== "ALL") {
    list = list.filter((c) => c.college_id === collegeId);
  }
  if (department && department !== "ALL") {
    list = list.filter((c) => c.department === department);
  }

  const seen = new Set<string>();
  const deduped: T[] = [];
  for (const c of list) {
    const key = getCourseDedupeKey(c);
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(c);
  }
  return deduped;
}

export function doesStudentCourseMatchFilter(params: {
  studentCourseId: string;
  studentMasterCourseId?: string | null;
  studentCourseCode?: string | null;
  selectedCourseId?: string | null;
  collegeId?: string | null;
  allCourses: ResolvableCourseOption[];
}): boolean {
  const {
    studentCourseId,
    studentMasterCourseId,
    studentCourseCode,
    selectedCourseId,
    collegeId,
    allCourses,
  } = params;
  if (!selectedCourseId || selectedCourseId === "ALL") return true;
  if (studentCourseId === selectedCourseId) return true;

  // When "All Colleges" is active, match across colleges by masterCourseId or normalized code
  if (!collegeId || collegeId === "ALL") {
    const picked = allCourses.find((c) => c.id === selectedCourseId);
    if (!picked) return false;
    if (
      picked.master_course_id &&
      studentMasterCourseId &&
      picked.master_course_id === studentMasterCourseId
    ) {
      return true;
    }
    const pickedCode = (picked.course_code || picked.code || "").trim().toUpperCase();
    const stuCode = (studentCourseCode || "").trim().toUpperCase();
    if (pickedCode && stuCode && pickedCode === stuCode) {
      return true;
    }
  }
  return false;
}
