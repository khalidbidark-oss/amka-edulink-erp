"use client";

import * as React from "react";
import Link from "next/link";
import { CheckCircle2, UserPlus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { UnifiedStudentRegistrationForm } from "@/components/shared/UnifiedStudentRegistrationForm";

export function AgentPortalSubmitClient() {
  const [successRef, setSuccessRef] = React.useState<{ referenceNo: string } | null>(null);
  const [formKey, setFormKey] = React.useState(0);
  const [agentLabel, setAgentLabel] = React.useState("Authenticated Partner Agent");

  React.useEffect(() => {
    fetch("/api/agent-portal/profile", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.data?.agencyName && j?.data?.agentCode) {
          setAgentLabel(`${j.data.agencyName} (${j.data.agentCode})`);
        }
      })
      .catch(() => undefined);
  }, []);

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <UserPlus className="h-6 w-6 text-blue-700" />
          Submit New Student / Lead
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Using the unified AMKA student registration form. Duplicate mobile numbers are blocked automatically to protect agent attribution.
        </p>
      </div>

      {successRef && (
        <Card className="p-5 border-emerald-300 bg-emerald-50 space-y-3">
          <div className="flex items-start gap-2.5 text-sm text-emerald-950">
            <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">
                Student Submitted to AMKA EduLink HQ — Pending College Assignment ✓
              </p>
              <p className="text-xs text-emerald-800 mt-0.5">
                Reference ID: <strong className="font-mono">{successRef.referenceNo}</strong>
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 pl-7">
            <Link
              href="/agent-portal/students"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              <Users className="h-3.5 w-3.5" /> View My Students
            </Link>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setSuccessRef(null);
                setFormKey((k) => k + 1);
              }}
            >
              + Submit Another Student
            </Button>
          </div>
        </Card>
      )}

      <Card className="p-6">
        <UnifiedStudentRegistrationForm
          key={formKey}
          mode="AGENT_SUBMIT"
          submitUrl="/api/agent-portal/submit"
          agentBannerLabel={agentLabel}
          onSuccess={(res) => {
            if (res.referenceId) {
              setSuccessRef({ referenceNo: res.referenceId });
            }
          }}
        />
      </Card>
    </div>
  );
}
