"use client";

import * as React from "react";
import { Plus, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/inputs";

export interface MasterCollegeOption {
  id: string;
  full_name: string;
  name: string;
  code: string;
  location: string;
  city: string;
  state: string;
  is_active: boolean;
}

export interface MasterSessionOption {
  id: string;
  label: string;
  collegeId: string | null;
  is_current: boolean;
  is_active: boolean;
}

export interface MasterCourseOption {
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

export interface MasterSubjectOption {
  id: string;
  college_id: string;
  course_id: string;
  master_course_id: string | null;
  academic_year: number;
  code: string;
  name: string;
  subject_type: string;
}

export interface MasterRoomOption {
  id: string;
  college_id: string;
  room_code: string;
  room_name: string;
  room_type: string;
  capacity: number;
}

export interface MasterAccountOption {
  id: string;
  college_id: string;
  college_name: string;
  college_code: string;
  account_name: string;
  account_type: "CASH" | "BANK";
  bank_name: string | null;
  upi_id: string | null;
  is_trust_hq: boolean;
  is_default: boolean;
  is_default_fee_account: boolean;
  current_balance: number;
}

export interface MasterCatalogCourseOption {
  id: string;
  full_course_name: string;
  name: string;
  course_code: string;
  code: string;
  department: string;
  program_level: string;
  duration_years: number;
  duration_label: string;
  available_years: Array<{ year: number; label: string }>;
}

export interface MasterOptionsPayload {
  colleges: MasterCollegeOption[];
  academic_sessions: MasterSessionOption[];
  college_courses: MasterCourseOption[];
  master_departments: string[];
  master_courses: MasterCatalogCourseOption[];
  departments: string[];
  course_subjects: MasterSubjectOption[];
  college_rooms: MasterRoomOption[];
  cash_bank_accounts: MasterAccountOption[];
}

export interface AcademicCascadeValue {
  collegeId: string;
  sessionId: string;
  courseId: string;
  department: string;
  year: string;
  subjectId: string;
}

let cachedMasterFetch: Promise<MasterOptionsPayload | null> | null = null;
let cachedAt = 0;

export async function fetchMasterOptions(force = false): Promise<MasterOptionsPayload | null> {
  const now = Date.now();
  if (!force && cachedMasterFetch && now - cachedAt < 10_000) {
    return cachedMasterFetch;
  }
  cachedAt = now;
  cachedMasterFetch = fetch("/api/master/options", { cache: "no-store" })
    .then(async (res) => {
      if (!res.ok) return null;
      return (await res.json()) as MasterOptionsPayload;
    })
    .catch(() => null);
  return cachedMasterFetch;
}

export function AcademicCascadeSelector({
  value,
  onChange,
  masterOptions: externalOptions,
  onOptionsLoaded,
  showCollege = true,
  showSession = false,
  showCourse = true,
  showDepartment = false,
  showYear = false,
  showSubject = false,
  allowAllOption = false,
  allowQuickAddSubject = false,
  requiredCollege = false,
  requiredSession = false,
  requiredCourse = false,
  requiredYear = false,
  requiredSubject = false,
  disabled = false,
  gridClassName = "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3",
}: {
  value: Partial<AcademicCascadeValue>;
  onChange: (next: AcademicCascadeValue) => void;
  masterOptions?: MasterOptionsPayload | null;
  onOptionsLoaded?: (options: MasterOptionsPayload) => void;
  showCollege?: boolean;
  showSession?: boolean;
  showCourse?: boolean;
  showDepartment?: boolean;
  showYear?: boolean;
  showSubject?: boolean;
  allowAllOption?: boolean;
  allowQuickAddSubject?: boolean;
  requiredCollege?: boolean;
  requiredSession?: boolean;
  requiredCourse?: boolean;
  requiredYear?: boolean;
  requiredSubject?: boolean;
  disabled?: boolean;
  gridClassName?: string;
}) {
  const [internalOptions, setInternalOptions] = React.useState<MasterOptionsPayload | null>(
    externalOptions ?? null
  );
  const [loading, setLoading] = React.useState(!externalOptions);
  const [quickOpen, setQuickOpen] = React.useState(false);
  const [quickName, setQuickName] = React.useState("");
  const [quickCode, setQuickCode] = React.useState("");
  const [quickSaving, setQuickSaving] = React.useState(false);

  const options = externalOptions ?? internalOptions;

  const loadOptions = React.useCallback(
    async (force = false) => {
      if (externalOptions && !force) return;
      setLoading(true);
      const data = await fetchMasterOptions(force);
      if (data) {
        setInternalOptions(data);
        onOptionsLoaded?.(data);
      }
      setLoading(false);
    },
    [externalOptions, onOptionsLoaded]
  );

  React.useEffect(() => {
    if (!externalOptions) {
      loadOptions(false);
    } else {
      setInternalOptions(externalOptions);
      setLoading(false);
    }
  }, [externalOptions, loadOptions]);

  const current: AcademicCascadeValue = {
    collegeId: value.collegeId ?? "",
    sessionId: value.sessionId ?? "",
    courseId: value.courseId ?? "",
    department: value.department ?? "",
    year: value.year ?? "",
    subjectId: value.subjectId ?? "",
  };

  const colleges = options?.colleges ?? [];
  const sessions = React.useMemo(() => {
    const all = options?.academic_sessions ?? [];
    if (!current.collegeId || current.collegeId === "ALL") return all;
    return all.filter((s) => !s.collegeId || s.collegeId === current.collegeId);
  }, [options, current.collegeId]);

  const filteredCourses = React.useMemo(() => {
    const all = options?.college_courses ?? [];
    let list = all;
    if (current.collegeId && current.collegeId !== "ALL") {
      list = list.filter((c) => c.college_id === current.collegeId);
    }
    if (current.department && current.department !== "ALL") {
      list = list.filter((c) => c.department === current.department);
    }
    return list;
  }, [options, current.collegeId, current.department]);

  const selectedCourse = React.useMemo(
    () => filteredCourses.find((c) => c.id === current.courseId) ?? null,
    [filteredCourses, current.courseId]
  );

  const availableYears = React.useMemo(() => {
    if (selectedCourse) return selectedCourse.available_years;
    return [
      { year: 1, label: "1st Year" },
      { year: 2, label: "2nd Year" },
      { year: 3, label: "3rd Year" },
      { year: 4, label: "4th Year" },
    ];
  }, [selectedCourse]);

  const filteredSubjects = React.useMemo(() => {
    const all = options?.course_subjects ?? [];
    return all.filter((s) => {
      if (current.collegeId && current.collegeId !== "ALL" && s.college_id !== current.collegeId) {
        return false;
      }
      if (current.courseId && current.courseId !== "ALL" && s.course_id !== current.courseId) {
        return false;
      }
      if (current.year && current.year !== "ALL" && s.academic_year !== Number(current.year)) {
        return false;
      }
      return true;
    });
  }, [options, current.collegeId, current.courseId, current.year]);

  function handleCollegeChange(nextCollegeId: string) {
    const validCourses = (options?.college_courses ?? []).filter(
      (c) => !nextCollegeId || nextCollegeId === "ALL" || c.college_id === nextCollegeId
    );
    const keepCourse = validCourses.find((c) => c.id === current.courseId);
    onChange({
      collegeId: nextCollegeId,
      sessionId: current.sessionId,
      courseId: keepCourse ? keepCourse.id : allowAllOption ? "ALL" : "",
      department: keepCourse ? keepCourse.department : allowAllOption ? "ALL" : "",
      year: keepCourse ? current.year : allowAllOption ? "ALL" : "",
      subjectId: "",
    });
  }

  function handleDepartmentChange(nextDept: string) {
    onChange({
      ...current,
      department: nextDept,
      courseId: allowAllOption ? "ALL" : "",
      year: allowAllOption ? "ALL" : "",
      subjectId: "",
    });
  }

  function handleCourseChange(nextCourseId: string) {
    const course = (options?.college_courses ?? []).find((c) => c.id === nextCourseId) ?? null;
    const maxYears = course?.duration_years ?? 4;
    const numericYear = Number(current.year);
    const validYear =
      current.year === "ALL" || (Number.isFinite(numericYear) && numericYear >= 1 && numericYear <= maxYears);
    onChange({
      ...current,
      courseId: nextCourseId,
      department: course ? course.department : current.department,
      year: validYear ? current.year : course ? "1" : "",
      subjectId: "",
    });
  }

  function handleYearChange(nextYear: string) {
    onChange({
      ...current,
      year: nextYear,
      subjectId: "",
    });
  }

  async function handleQuickAddSubject(e: React.FormEvent) {
    e.preventDefault();
    if (!current.collegeId || !current.courseId || !current.year) {
      toast.error("Select College, Course, and Year first.");
      return;
    }
    setQuickSaving(true);
    try {
      const res = await fetch("/api/academics/subjects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collegeId: current.collegeId,
          courseId: current.courseId,
          academicYear: Number(current.year) || 1,
          name: quickName.trim(),
          code: quickCode.trim().toUpperCase(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Could not add subject");
        return;
      }
      toast.success(`Subject "${json.data?.name ?? quickName}" added`);
      setQuickOpen(false);
      setQuickName("");
      setQuickCode("");
      await loadOptions(true);
      if (json.data?.id) {
        onChange({ ...current, subjectId: json.data.id });
      }
    } finally {
      setQuickSaving(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className={gridClassName}>
        {showCollege && (
          <div>
            <Label>College {requiredCollege && "*"}</Label>
            <Select
              value={current.collegeId}
              onChange={(e) => handleCollegeChange(e.target.value)}
              disabled={disabled || loading}
              required={requiredCollege}
            >
              <option value={allowAllOption ? "ALL" : ""}>
                {loading
                  ? "Loading colleges..."
                  : allowAllOption
                    ? "All Affiliated Colleges"
                    : "Select College..."}
              </option>
              {colleges.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.full_name} ({c.code})
                </option>
              ))}
            </Select>
          </div>
        )}

        {showSession && (
          <div>
            <Label>Academic Session {requiredSession && "*"}</Label>
            <Select
              value={current.sessionId}
              onChange={(e) => onChange({ ...current, sessionId: e.target.value })}
              disabled={disabled || loading}
              required={requiredSession}
            >
              <option value={allowAllOption ? "ALL" : ""}>
                {allowAllOption ? "All Academic Sessions" : "Select Session..."}
              </option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label} {s.is_current ? "(Current)" : ""}
                </option>
              ))}
            </Select>
          </div>
        )}

        {showDepartment && (
          <div>
            <Label>Department</Label>
            <Select
              value={current.department}
              onChange={(e) => handleDepartmentChange(e.target.value)}
              disabled={disabled || loading}
            >
              <option value={allowAllOption ? "ALL" : ""}>
                {allowAllOption ? "All Departments" : "Select Department..."}
              </option>
              {(options?.departments ?? []).map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </Select>
          </div>
        )}

        {showCourse && (
          <div>
            <Label>Course {requiredCourse && "*"}</Label>
            <Select
              value={current.courseId}
              onChange={(e) => handleCourseChange(e.target.value)}
              disabled={disabled || loading}
              required={requiredCourse}
            >
              <option value={allowAllOption ? "ALL" : ""}>
                {allowAllOption ? "All Courses" : "Select Course..."}
              </option>
              {filteredCourses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.full_course_name} ({c.course_code})
                </option>
              ))}
            </Select>
          </div>
        )}

        {showYear && (
          <div>
            <Label>Course Year {requiredYear && "*"}</Label>
            <Select
              value={current.year}
              onChange={(e) => handleYearChange(e.target.value)}
              disabled={disabled || loading}
              required={requiredYear}
            >
              <option value={allowAllOption ? "ALL" : ""}>
                {allowAllOption ? "All Years" : "Select Year..."}
              </option>
              {availableYears.map((y) => (
                <option key={y.year} value={String(y.year)}>
                  {y.label}
                </option>
              ))}
            </Select>
          </div>
        )}

        {showSubject && (
          <div>
            <div className="flex items-center justify-between">
              <Label>Subject {requiredSubject && "*"}</Label>
              {allowQuickAddSubject && current.collegeId && current.courseId && current.year && (
                <button
                  type="button"
                  onClick={() => setQuickOpen((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                >
                  <Plus className="h-3 w-3" /> Quick Add
                </button>
              )}
            </div>
            <Select
              value={current.subjectId}
              onChange={(e) => onChange({ ...current, subjectId: e.target.value })}
              disabled={disabled || loading}
              required={requiredSubject}
            >
              <option value={allowAllOption ? "ALL" : ""}>
                {allowAllOption ? "All Subjects" : "Select Subject..."}
              </option>
              {filteredSubjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </Select>
          </div>
        )}
      </div>

      {quickOpen && (
        <form
          onSubmit={handleQuickAddSubject}
          className="flex flex-wrap items-end gap-2 rounded-lg border border-blue-200 bg-blue-50/50 p-3"
        >
          <div className="flex-1 min-w-[160px]">
            <Label className="text-xs">Subject Name *</Label>
            <Input
              value={quickName}
              onChange={(e) => setQuickName(e.target.value)}
              placeholder="e.g. Anatomy & Physiology"
              required
            />
          </div>
          <div className="w-32">
            <Label className="text-xs">Subject Code *</Label>
            <Input
              value={quickCode}
              onChange={(e) => setQuickCode(e.target.value.toUpperCase())}
              placeholder="ANAT-101"
              required
            />
          </div>
          <Button type="submit" size="sm" disabled={quickSaving}>
            {quickSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Save Subject"}
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => setQuickOpen(false)}>
            Cancel
          </Button>
        </form>
      )}
    </div>
  );
}
