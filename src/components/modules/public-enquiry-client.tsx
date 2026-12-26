"use client";

import * as React from "react";
import { CheckCircle2, GraduationCap, MapPin } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/inputs";

interface CollegeInfo {
  name: string;
  code: string;
  slug: string;
  city: string;
  state: string;
  university: { name: string; code: string };
  courses: Array<{ id: string; name: string; code: string; level: string; durationMonths: number }>;
}

export function PublicEnquiryClient({ college }: { college: CollegeInfo }) {
  const [submitting, setSubmitting] = React.useState(false);
  const [submittedRef, setSubmittedRef] = React.useState<string | null>(null);
  const [form, setForm] = React.useState({
    courseId: college.courses[0]?.id ?? "",
    fullName: "",
    phone: "",
    email: "",
    city: "",
    state: "",
    notes: "",
    consentAccepted: false,
  });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.consentAccepted) {
      toast.error("Please accept the data-use consent checkbox.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/public/enquiries/${college.slug}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Unable to submit enquiry");
        setSubmitting(false);
        return;
      }
      setSubmittedRef(json.referenceId);
      toast.success("Enquiry submitted successfully!");
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 py-10 px-4">
      <div className="mx-auto max-w-2xl">
        <div className="rounded-2xl bg-blue-900 px-6 py-7 text-white shadow-sm">
          <div className="flex items-center gap-2 text-blue-200 text-xs font-medium">
            <GraduationCap className="h-4 w-4" />
            Amka EduLink · Official Admission Enquiry Portal
          </div>
          <h1 className="mt-2 text-2xl font-bold">{college.name}</h1>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-blue-200">
            <MapPin className="h-3.5 w-3.5" />
            {college.city}, {college.state} · Affiliated to {college.university.code}
          </p>
        </div>

        <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs">
          {submittedRef ? (
            <div className="py-8 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                <CheckCircle2 className="h-7 w-7" />
              </div>
              <h2 className="mt-4 text-xl font-bold text-slate-900">
                Enquiry Received!
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                Our admission team at <strong>{college.name}</strong> will reach out shortly.
              </p>
              <p className="mt-3 text-xs font-mono text-slate-500">
                Reference ID: {submittedRef}
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Request Admission Information
                </h2>
                <p className="text-xs text-slate-500">
                  Fill in your contact details and preferred course.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <Label htmlFor="pe-course">Preferred Course *</Label>
                  <Select
                    id="pe-course"
                    value={form.courseId}
                    onChange={(e) => setForm({ ...form, courseId: e.target.value })}
                  >
                    <option value="">Select course...</option>
                    {college.courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.code}) — {c.level}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label htmlFor="pe-name">Full Name *</Label>
                  <Input
                    id="pe-name"
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="pe-phone">Mobile Number *</Label>
                  <Input
                    id="pe-phone"
                    placeholder="+91 98XXXXXXXX"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="pe-email">Email Address</Label>
                  <Input
                    id="pe-email"
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="pe-city">City</Label>
                  <Input
                    id="pe-city"
                    value={form.city}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                  />
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor="pe-notes">Questions / Remarks</Label>
                  <Textarea
                    id="pe-notes"
                    rows={3}
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  />
                </div>
                <div className="sm:col-span-2 flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <input
                    id="pe-consent"
                    type="checkbox"
                    checked={form.consentAccepted}
                    onChange={(e) =>
                      setForm({ ...form, consentAccepted: e.target.checked })
                    }
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700"
                    required
                  />
                  <label htmlFor="pe-consent" className="text-xs text-slate-600 leading-relaxed">
                    I consent to {college.name} and Amka EduLink collecting and processing my
                    contact details strictly for admission counselling and academic enquiry purposes.
                  </label>
                </div>
              </div>
              <Button type="submit" className="w-full" disabled={submitting}>
                {submitting ? "Submitting..." : "Submit Admission Enquiry"}
              </Button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
