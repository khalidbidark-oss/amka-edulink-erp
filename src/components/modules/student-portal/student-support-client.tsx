"use client";

import * as React from "react";
import { Building2, Mail, Phone } from "lucide-react";
import { Card } from "@/components/ui/card";

interface SupportInfo {
  college?: {
    name: string;
    code: string;
    address: string | null;
    city: string;
    state: string;
    contactEmail: string;
    contactPhone: string;
  };
}

export function StudentSupportClient() {
  const [info, setInfo] = React.useState<SupportInfo | null>(null);

  React.useEffect(() => {
    fetch("/api/student-portal/profile", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.student?.college) setInfo({ college: j.student.college });
      })
      .catch(() => undefined);
  }, []);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Help &amp; College Support</h1>

      <Card className="p-6 space-y-4">
        <div className="flex items-center gap-2 text-base font-bold text-slate-900">
          <Building2 className="h-5 w-5 text-blue-700" />
          <span>{info?.college?.name ?? "Your Affiliated College"}</span>
        </div>
        <div className="text-sm text-slate-600 space-y-2">
          <p>
            Address:{" "}
            <strong>
              {[info?.college?.address, info?.college?.city, info?.college?.state]
                .filter(Boolean)
                .join(", ") || "Campus Administration Office"}
            </strong>
          </p>
          <p className="flex items-center gap-2">
            <Phone className="h-4 w-4 text-slate-400" />
            <span>{info?.college?.contactPhone || "Contact College Office"}</span>
          </p>
          <p className="flex items-center gap-2">
            <Mail className="h-4 w-4 text-slate-400" />
            <span>{info?.college?.contactEmail || "admissions@amkaedulink.in"}</span>
          </p>
        </div>
      </Card>
    </div>
  );
}
