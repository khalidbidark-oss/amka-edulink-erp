"use client";

import * as React from "react";
import Link from "next/link";
import {
  CalendarClock,
  ClipboardCheck,
  FileCheck2,
  GraduationCap,
  IndianRupee,
  UserCheck,
} from "lucide-react";
import { toast } from "sonner";
import { Badge, Card } from "@/components/ui/card";
import { formatINR } from "@/lib/utils";

interface OverviewPayload {
  student: {
    id: string;
    enrollmentNo: string;
    rollNo: string | null;
    fullName: string;
    email: string;
    phone: string;
    photoKey: string | null;
    currentYear: number;
    currentSemester: string | null;
    status: string;
    college: { name: string; code: string; city: string; state: string };
    course: { name: string; code: string; department: string };
    session: { label: string };
    campus?: { name: string; code: string } | null;
    section?: { name: string } | null;
  } | null;
  kpis: {
    totalFee: number;
    paidFee: number;
    pendingFee: number;
    attendancePct: number;
    totalAttendanceSessions: number;
    totalDocs: number;
    verifiedDocs: number;
  };
  upcomingExams: Array<{
    id: string;
    examTitle: string;
    examType: string;
    subjectName: string;
    subjectCode: string;
    examDate: string;
  }>;
}

export function StudentDashboardClient() {
  const [loading, setLoading] = React.useState(true);
  const [data, setData] = React.useState<OverviewPayload | null>(null);

  React.useEffect(() => {
    fetch("/api/student-portal/overview", { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "Failed to load student overview");
        return j as OverviewPayload;
      })
      .then(setData)
      .catch((err) => toast.error(err instanceof Error ? err.message : "Load failed"))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <Card className="p-8 text-center text-slate-500">Loading your Student Portal...</Card>;
  }
  if (!data?.student) {
    return <Card className="p-8 text-center text-slate-500">Student profile not found.</Card>;
  }

  const s = data.student;
  const k = data.kpis;

  return (
    <div className="space-y-6">
      {/* Profile Banner */}
      <Card className="p-5 bg-gradient-to-r from-blue-950 to-blue-800 text-white border-0">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold">{s.fullName}</h1>
              <Badge className="bg-white/20 text-white border-white/30">
                {s.enrollmentNo}
              </Badge>
              {!s.photoKey && (
                <Badge variant="warning">Photo Pending</Badge>
              )}
            </div>
            <p className="text-sm text-blue-100">
              {s.course.name} ({s.course.code}) · Year {s.currentYear}
              {s.currentSemester ? ` · ${s.currentSemester}` : ""}
              {s.section?.name ? ` · ${s.section.name}` : ""}
            </p>
            <p className="text-xs text-blue-200">
              {s.college.name} ({s.college.code})
              {s.campus?.name ? ` · ${s.campus.name}` : ""} · Session {s.session.label}
            </p>
          </div>
          <Link
            href="/student-portal/profile"
            className="rounded-lg bg-white px-4 py-2 text-xs font-bold text-blue-900 hover:bg-blue-50 transition-colors"
          >
            Profile &amp; ID Card →
          </Link>
        </div>
      </Card>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase text-slate-500">Attendance</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{k.attendancePct}%</p>
            <p className="text-xs text-slate-500">{k.totalAttendanceSessions} sessions</p>
          </div>
          <ClipboardCheck className="h-6 w-6 text-blue-700" />
        </Card>
        <Card className="p-4 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase text-slate-500">Total / Paid Fee</p>
            <p className="text-2xl font-bold text-emerald-700 mt-1">{formatINR(k.paidFee)}</p>
            <p className="text-xs text-slate-500">of {formatINR(k.totalFee)}</p>
          </div>
          <IndianRupee className="h-6 w-6 text-emerald-600" />
        </Card>
        <Card className="p-4 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase text-slate-500">Pending Fee</p>
            <p className="text-2xl font-bold text-rose-600 mt-1">{formatINR(k.pendingFee)}</p>
            <Link href="/student-portal/fees" className="text-xs font-semibold text-blue-700 hover:underline">
              View Receipts →
            </Link>
          </div>
          <GraduationCap className="h-6 w-6 text-rose-600" />
        </Card>
        <Card className="p-4 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase text-slate-500">Verified Docs</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">
              {k.verifiedDocs} / {k.totalDocs}
            </p>
            <Link href="/student-portal/profile" className="text-xs font-semibold text-blue-700 hover:underline">
              View Documents →
            </Link>
          </div>
          <FileCheck2 className="h-6 w-6 text-indigo-600" />
        </Card>
      </div>

      {/* Upcoming Exams + Quick Links */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-blue-700" />
            Upcoming Exam Schedule
          </h2>
          {data.upcomingExams.length === 0 ? (
            <p className="text-xs text-slate-500">No upcoming exams scheduled.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.upcomingExams.map((ex) => (
                <div key={ex.id} className="py-2 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-semibold text-slate-800">{ex.subjectName}</p>
                    <p className="text-slate-500">{ex.examTitle} ({ex.examType})</p>
                  </div>
                  <Badge variant="info">{ex.examDate}</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <UserCheck className="h-4 w-4 text-blue-700" />
            Quick Student Services
          </h2>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <Link href="/student-portal/fees" className="rounded-lg border border-slate-200 p-3 hover:bg-slate-50 font-semibold text-slate-800">
              Fees &amp; Receipts →
            </Link>
            <Link href="/student-portal/academics" className="rounded-lg border border-slate-200 p-3 hover:bg-slate-50 font-semibold text-slate-800">
              Attendance &amp; Timetable →
            </Link>
            <Link href="/student-portal/profile" className="rounded-lg border border-slate-200 p-3 hover:bg-slate-50 font-semibold text-slate-800">
              Digital ID Card →
            </Link>
            <Link href="/student-portal/support" className="rounded-lg border border-slate-200 p-3 hover:bg-slate-50 font-semibold text-slate-800">
              College Helpdesk →
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
