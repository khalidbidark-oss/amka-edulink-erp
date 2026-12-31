"use client";

import * as React from "react";
import { Award, BookOpen, CalendarClock, ClipboardCheck } from "lucide-react";
import { toast } from "sonner";
import { Badge, Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface AcademicsPayload {
  enabledCollegeModules: string[] | null;
  attendance: {
    total: number;
    present: number;
    percentage: number;
    records: Array<{ id: string; status: string; date: string; subjectName: string }>;
  };
  timetable: Array<{
    id: string;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    subjectName: string;
    facultyName: string;
    roomName: string;
  }>;
  exams: {
    admitCards: Array<{ id: string; examTitle: string; examType: string; eligibilityStatus: string }>;
    marks: Array<{
      id: string;
      examTitle: string;
      subjectName: string;
      marksObtained: number | null;
      maxMarks: number;
      grade: string | null;
      resultStatus: string;
    }>;
  };
  studyMaterials: Array<{
    id: string;
    title: string;
    materialType: string;
    subjectName: string;
    fileUrl: string | null;
    createdAt: string;
  }>;
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function StudentAcademicsClient() {
  const [loading, setLoading] = React.useState(true);
  const [data, setData] = React.useState<AcademicsPayload | null>(null);
  const [tab, setTab] = React.useState<"attendance" | "timetable" | "exams" | "lms">("attendance");

  React.useEffect(() => {
    fetch("/api/student-portal/academics", { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "Failed to load academics");
        return j as AcademicsPayload;
      })
      .then(setData)
      .catch((err) => toast.error(err instanceof Error ? err.message : "Load failed"))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <Card className="p-8 text-center text-slate-500">Loading academics...</Card>;
  }

  const enabled = data?.enabledCollegeModules ? new Set(data.enabledCollegeModules) : null;
  const tabs = [
    { key: "attendance" as const, label: "Attendance", icon: ClipboardCheck, show: !enabled || enabled.has("attendance") },
    { key: "timetable" as const, label: "Timetable", icon: CalendarClock, show: !enabled || enabled.has("timetable") },
    { key: "exams" as const, label: "Exams & Results", icon: Award, show: !enabled || enabled.has("exams") },
    { key: "lms" as const, label: "Study Material", icon: BookOpen, show: !enabled || enabled.has("lms") },
  ].filter((t) => t.show);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Academics &amp; Campus</h1>

      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer",
                tab === t.key
                  ? "bg-blue-900 text-white"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {tab === "attendance" && (
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">My Attendance Summary</h2>
            <Badge variant={(data?.attendance.percentage ?? 100) >= 75 ? "success" : "danger"}>
              {data?.attendance.percentage ?? 100}% ({data?.attendance.present ?? 0}/{data?.attendance.total ?? 0})
            </Badge>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {!data?.attendance.records.length ? (
              <p className="text-slate-500">No attendance sessions recorded yet.</p>
            ) : (
              data.attendance.records.map((r) => (
                <div key={r.id} className="py-2 flex items-center justify-between">
                  <span>{r.date} · <strong>{r.subjectName}</strong></span>
                  <Badge variant={r.status === "PRESENT" ? "success" : "warning"}>{r.status}</Badge>
                </div>
              ))
            )}
          </div>
        </Card>
      )}

      {tab === "timetable" && (
        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-bold text-slate-900">Weekly Class Timetable</h2>
          {!data?.timetable.length ? (
            <p className="text-xs text-slate-500">No timetable slots published yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {data.timetable.map((t) => (
                <div key={t.id} className="py-2 flex items-center justify-between">
                  <div>
                    <p className="font-semibold text-slate-900">{t.subjectName}</p>
                    <p className="text-slate-500">{t.facultyName} · {t.roomName}</p>
                  </div>
                  <Badge variant="info">{DAYS[t.dayOfWeek] ?? `Day ${t.dayOfWeek}`} {t.startTime}–{t.endTime}</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {tab === "exams" && (
        <Card className="p-5 space-y-4">
          <h2 className="text-sm font-bold text-slate-900">Exam Marks &amp; Results</h2>
          {!data?.exams.marks.length ? (
            <p className="text-xs text-slate-500">No exam results published yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {data.exams.marks.map((m) => (
                <div key={m.id} className="py-2 flex items-center justify-between">
                  <div>
                    <p className="font-semibold text-slate-900">{m.subjectName}</p>
                    <p className="text-slate-500">{m.examTitle}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold">{m.marksObtained ?? "AB"} / {m.maxMarks}</span>
                    {m.grade && <Badge variant="info">{m.grade}</Badge>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {tab === "lms" && (
        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-bold text-slate-900">Study Materials &amp; Notes</h2>
          {!data?.studyMaterials.length ? (
            <p className="text-xs text-slate-500">No study materials uploaded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {data.studyMaterials.map((sm) => (
                <div key={sm.id} className="py-2 flex items-center justify-between">
                  <div>
                    <p className="font-semibold text-slate-900">{sm.title}</p>
                    <p className="text-slate-500">{sm.subjectName} · {sm.materialType} · {sm.createdAt}</p>
                  </div>
                  {sm.fileUrl && (
                    <a
                      href={sm.fileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-blue-700 hover:underline"
                    >
                      Open →
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
