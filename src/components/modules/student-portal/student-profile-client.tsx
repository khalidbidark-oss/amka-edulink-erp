"use client";

import * as React from "react";
import { Download, FileCheck2, IdCard, User } from "lucide-react";
import { toast } from "sonner";
import { Badge, Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

interface ProfilePayload {
  student: {
    id: string;
    enrollmentNo: string;
    rollNo: string | null;
    fullName: string;
    email: string;
    phone: string;
    dob: string | null;
    gender: string | null;
    guardianName: string | null;
    motherName: string | null;
    bloodGroup: string | null;
    address: string | null;
    city: string | null;
    state: string | null;
    photoKey: string | null;
    currentYear: number;
    currentSemester: string | null;
    college: { name: string; code: string };
    course: { name: string; code: string; department: string };
    session: { label: string };
    campus?: { name: string } | null;
    section?: { name: string } | null;
  } | null;
  documents: Array<{
    id: string;
    docType: string;
    originalName: string;
    verificationStatus: string;
    rejectionReason: string | null;
    downloadUrl: string;
  }>;
  idCard: {
    id: string;
    cardNumber: string;
    status: string;
    issueDate: string;
    expiryDate: string | null;
  } | null;
}

export function StudentProfileClient() {
  const [loading, setLoading] = React.useState(true);
  const [data, setData] = React.useState<ProfilePayload | null>(null);

  React.useEffect(() => {
    fetch("/api/student-portal/profile", { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "Failed to load profile");
        return j as ProfilePayload;
      })
      .then(setData)
      .catch((err) => toast.error(err instanceof Error ? err.message : "Load failed"))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <Card className="p-8 text-center text-slate-500">Loading profile &amp; documents...</Card>;
  }
  if (!data?.student) {
    return <Card className="p-8 text-center text-slate-500">Profile unavailable.</Card>;
  }

  const s = data.student;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">My Profile, Documents &amp; ID Card</h1>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2 p-5 space-y-4">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <User className="h-4 w-4 text-blue-700" />
            Academic &amp; Personal Record (Read-Only)
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div><span className="text-slate-500">Full Name:</span> <strong className="text-slate-900">{s.fullName}</strong></div>
            <div><span className="text-slate-500">Enrollment No.:</span> <strong className="text-slate-900">{s.enrollmentNo}</strong></div>
            <div><span className="text-slate-500">College:</span> <strong className="text-slate-900">{s.college.name} ({s.college.code})</strong></div>
            <div><span className="text-slate-500">Course:</span> <strong className="text-slate-900">{s.course.name} ({s.course.code})</strong></div>
            <div><span className="text-slate-500">Academic Session:</span> <strong className="text-slate-900">{s.session.label}</strong></div>
            <div><span className="text-slate-500">Year / Sem:</span> <strong className="text-slate-900">Year {s.currentYear} {s.currentSemester ? `(${s.currentSemester})` : ""}</strong></div>
            <div><span className="text-slate-500">Guardian:</span> <strong className="text-slate-900">{s.guardianName || "—"}</strong></div>
            <div><span className="text-slate-500">Phone / Email:</span> <strong className="text-slate-900">{s.phone} · {s.email}</strong></div>
            <div className="sm:col-span-2"><span className="text-slate-500">Address:</span> <strong className="text-slate-900">{[s.address, s.city, s.state].filter(Boolean).join(", ") || "—"}</strong></div>
          </div>
        </Card>

        <Card className="p-5 space-y-4">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <IdCard className="h-4 w-4 text-blue-700" />
            Digital Student ID Card
          </h2>
          {data.idCard ? (
            <div className="space-y-3 text-xs">
              <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 space-y-1">
                <p className="font-bold text-blue-950">{s.college.name}</p>
                <p className="font-semibold text-slate-900">{s.fullName}</p>
                <p className="text-slate-600">Card No: {data.idCard.cardNumber}</p>
                <Badge variant={data.idCard.status === "ACTIVE" ? "success" : "default"}>
                  {data.idCard.status}
                </Badge>
              </div>
              <a
                href={`/api/pdf/id-cards/${data.idCard.id}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Button size="sm" className="w-full">
                  <Download className="h-3.5 w-3.5 mr-1.5" />
                  Download Official ID Card PDF
                </Button>
              </a>
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              Your Digital ID Card has not been issued yet. Contact College Administration.
            </p>
          )}
        </Card>
      </div>

      <Card className="p-5 space-y-3">
        <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <FileCheck2 className="h-4 w-4 text-blue-700" />
          Uploaded Documents &amp; Verification Status
        </h2>
        {data.documents.length === 0 ? (
          <p className="text-xs text-slate-500">No documents uploaded yet.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {data.documents.map((doc) => (
              <div key={doc.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-semibold text-slate-900">{doc.docType} — {doc.originalName}</p>
                  {doc.rejectionReason && (
                    <p className="text-rose-600">Reason: {doc.rejectionReason}</p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <Badge
                    variant={
                      doc.verificationStatus === "VERIFIED"
                        ? "success"
                        : doc.verificationStatus === "REJECTED"
                          ? "danger"
                          : "warning"
                    }
                  >
                    {doc.verificationStatus}
                  </Badge>
                  <a href={doc.downloadUrl} target="_blank" rel="noopener noreferrer">
                    <Button size="sm" variant="outline">
                      <Download className="h-3.5 w-3.5 mr-1" />
                      View
                    </Button>
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
