"use client";

import * as React from "react";
import { CheckCircle2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { UnifiedStudentRegistrationForm } from "@/components/shared/UnifiedStudentRegistrationForm";

export function AgentPortalSubmitClient() {
  const [successRef, setSuccessRef] = React.useState<{ referenceNo: string } | null>(null);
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
        <Card className="p-4 border-emerald-200 bg-emerald-50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm text-emerald-900">
            <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0" />
            <span>
              Student submitted to AMKA Admissions Queue! Reference:{" "}
              <strong className="font-mono">{successRef.referenceNo}</strong>
            </span>
          </div>
          <Button size="sm" variant="outline" onClick={() => setSuccessRef(null)}>
            Dismiss
          </Button>
        </Card>
      )}

      <Card className="p-6">
        <UnifiedStudentRegistrationForm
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
