"use client";

import * as React from "react";
import { CheckCircle2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";

export function AgentPortalSubmitClient() {
  const [colleges, setColleges] = React.useState<Array<{ id: string; name: string; code: string }>>([]);
  const [sessions, setSessions] = React.useState<Array<{ id: string; label: string; collegeId: string | null }>>([]);
  const [courses, setCourses] = React.useState<Array<{ id: string; name: string; collegeId: string }>>([]);

  const [collegeId, setCollegeId] = React.useState("");
  const [sessionId, setSessionId] = React.useState("");
  const [courseId, setCourseId] = React.useState("");
  const [fullName, setFullName] = React.useState("");
  const [fatherName, setFatherName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [twelfthPercent, setTwelfthPercent] = React.useState("");
  const [aadhaarNumber, setAadhaarNumber] = React.useState("");
  const [city, setCity] = React.useState("");
  const [state, setState] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [successRef, setSuccessRef] = React.useState<{ referenceNo: string; fullName: string } | null>(null);

  React.useEffect(() => {
    fetch("/api/agent-portal/catalog", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        setColleges(j.colleges ?? []);
        setSessions(j.sessions ?? []);
        setCourses(j.courses ?? []);
        if (j.colleges?.length === 1) setCollegeId(j.colleges[0].id);
        if (j.sessions?.length > 0) setSessionId(j.sessions[0].id);
      })
      .catch(() => undefined);
  }, []);

  const filteredCourses = courses.filter((c) => !collegeId || c.collegeId === collegeId);
  const filteredSessions = sessions.filter((s) => !s.collegeId || !collegeId || s.collegeId === collegeId);
  const pctNum = twelfthPercent.trim() ? Number(twelfthPercent) : null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/agent-portal/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collegeId,
          sessionId,
          courseId,
          fullName,
          fatherName,
          phone,
          email,
          twelfthPercent: pctNum,
          aadhaarNumber,
          city,
          state,
          notes,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Could not submit student");
        toast.error(json.error || "Submission blocked");
        return;
      }
      toast.success(`Submitted! Ref: ${json.data.referenceNo}`);
      setSuccessRef({ referenceNo: json.data.referenceNo, fullName: json.data.fullName });
      setFullName("");
      setFatherName("");
      setPhone("");
      setEmail("");
      setTwelfthPercent("");
      setAadhaarNumber("");
      setCity("");
      setState("");
      setNotes("");
    } catch {
      setErrorMsg("Network error submitting student.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Submit New Student / Lead
        </h1>
        <p className="mt-0.5 text-sm text-slate-500">
          Duplicate mobile numbers are automatically blocked to protect partner referral credit.
        </p>
      </div>

      {successRef && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 flex items-center gap-3 text-sm text-emerald-900">
          <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0" />
          <div>
            <strong>{successRef.fullName}</strong> submitted successfully! Reference:{" "}
            <span className="font-mono font-bold">{successRef.referenceNo}</span>. It is now in the Admissions Approval queue under your agency badge.
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800">
          {errorMsg}
        </div>
      )}

      <Card className="p-6">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label>College *</Label>
              <Select value={collegeId} onChange={(e) => { setCollegeId(e.target.value); setCourseId(""); }} required>
                <option value="">Select college...</option>
                {colleges.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}
              </Select>
            </div>
            <div>
              <Label>Academic Session *</Label>
              <Select value={sessionId} onChange={(e) => setSessionId(e.target.value)} required>
                <option value="">Select session...</option>
                {filteredSessions.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </Select>
            </div>
            <div className="sm:col-span-2">
              <Label>Course *</Label>
              <Select value={courseId} onChange={(e) => setCourseId(e.target.value)} required>
                <option value="">Select course...</option>
                {filteredCourses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </div>
            <div><Label>Student Full Name *</Label><Input value={fullName} onChange={(e) => setFullName(e.target.value)} required /></div>
            <div><Label>Father&apos;s Name</Label><Input value={fatherName} onChange={(e) => setFatherName(e.target.value)} /></div>
            <div><Label>Student Mobile / WhatsApp *</Label><Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="10-digit number" required /></div>
            <div><Label>Email (optional)</Label><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
            <div>
              <Label>12th / Qualifying %</Label>
              <Input type="number" step="0.01" min={0} max={100} value={twelfthPercent} onChange={(e) => setTwelfthPercent(e.target.value)} placeholder="e.g. 72.5" />
              {pctNum !== null && !Number.isNaN(pctNum) && (
                <p className={`mt-1 text-[11px] font-semibold ${pctNum >= 50 ? "text-emerald-700" : "text-amber-700"}`}>
                  {pctNum >= 50 ? "✓ Eligible (≥ 50%)" : "⚠ Below 50% — admission desk review required"}
                </p>
              )}
            </div>
            <div><Label>Aadhaar No. (optional)</Label><Input value={aadhaarNumber} onChange={(e) => setAadhaarNumber(e.target.value.replace(/\D/g, "").slice(0, 12))} placeholder="12 digits" className="font-mono" /></div>
            <div><Label>City</Label><Input value={city} onChange={(e) => setCity(e.target.value)} /></div>
            <div><Label>State</Label><Input value={state} onChange={(e) => setState(e.target.value)} /></div>
            <div className="sm:col-span-2"><Label>Remarks / Notes</Label><Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Hostel preference, document status, callback time..." /></div>
          </div>
          <div className="flex justify-end pt-2">
            <Button type="submit" disabled={submitting}>
              <UserPlus className="h-4 w-4" />
              {submitting ? "Submitting..." : "Submit Student Referral"}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
