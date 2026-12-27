export type ComplianceSeverity = "NONE" | "VALID" | "EXPIRING_SOON" | "EXPIRED";

export interface ComplianceStatus {
  severity: ComplianceSeverity;
  label: string;
  daysLeft: number | null;
  badgeClass: string;
}

export function getComplianceStatus(dateInput: Date | string | null | undefined): ComplianceStatus {
  if (!dateInput) {
    return {
      severity: "NONE",
      label: "Not Set",
      daysLeft: null,
      badgeClass: "bg-slate-100 text-slate-600 border-slate-200",
    };
  }
  const dt = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(dt.getTime())) {
    return {
      severity: "NONE",
      label: "Not Set",
      daysLeft: null,
      badgeClass: "bg-slate-100 text-slate-600 border-slate-200",
    };
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(dt);
  target.setHours(0, 0, 0, 0);
  const daysLeft = Math.ceil((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

  if (daysLeft < 0) {
    return {
      severity: "EXPIRED",
      label: `Expired (${Math.abs(daysLeft)}d ago)`,
      daysLeft,
      badgeClass: "bg-red-50 text-red-700 border-red-200",
    };
  }
  if (daysLeft <= 30) {
    return {
      severity: "EXPIRING_SOON",
      label: daysLeft === 0 ? "Expires Today" : `Expiring in ${daysLeft}d`,
      daysLeft,
      badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    };
  }
  return {
    severity: "VALID",
    label: `Valid (${daysLeft}d left)`,
    daysLeft,
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
  };
}

export function countVehicleComplianceAlerts(
  vehicles: Array<{
    insuranceExpiry?: string | Date | null;
    fitnessExpiry?: string | Date | null;
    permitExpiry?: string | Date | null;
    pucExpiry?: string | Date | null;
    isActive?: boolean;
  }>
): number {
  let alerts = 0;
  for (const v of vehicles) {
    if (v.isActive === false) continue;
    for (const d of [v.insuranceExpiry, v.fitnessExpiry, v.permitExpiry, v.pucExpiry]) {
      const st = getComplianceStatus(d);
      if (st.severity === "EXPIRED" || st.severity === "EXPIRING_SOON") alerts++;
    }
  }
  return alerts;
}

export const GATE_PASS_TYPE_LABELS: Record<string, string> = {
  LOCAL_OUTING: "Local Outing",
  HOME_LEAVE: "Home Leave",
  CLINICAL_DUTY: "Clinical Duty",
  MEDICAL: "Medical",
};

export const GATE_PASS_STATUS_META: Record<string, { label: string; badgeClass: string }> = {
  PENDING: { label: "Pending", badgeClass: "bg-slate-100 text-slate-700 border-slate-200" },
  APPROVED: { label: "Approved", badgeClass: "bg-blue-50 text-blue-800 border-blue-200" },
  OUT: { label: "Currently Out", badgeClass: "bg-amber-50 text-amber-800 border-amber-200" },
  RETURNED: { label: "Returned", badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  REJECTED: { label: "Rejected", badgeClass: "bg-red-50 text-red-700 border-red-200" },
  OVERDUE: { label: "Overdue!", badgeClass: "bg-red-600 text-white border-red-700" },
};

export const FUEL_LOG_TYPE_LABELS: Record<string, string> = {
  DIESEL_FUEL: "Diesel / Fuel",
  SERVICE_REPAIR: "Service & Repair",
  TYRE_PARTS: "Tyres & Parts",
  INSURANCE_TAX: "Insurance & Road Tax",
  OTHER: "Other Expense",
};

export const DEPOSIT_STATUS_LABELS: Record<string, string> = {
  PENDING: "Pending",
  COLLECTED: "Collected",
  REFUNDED: "Refunded",
  ADJUSTED: "Adjusted vs Dues",
};

export function buildGatePassWhatsAppText(params: {
  hostelName: string;
  studentName: string;
  enrollmentNo: string;
  passNo: string;
  passType: string;
  destination: string;
  outDatetime: string;
  expectedReturnDatetime: string;
  status: string;
}): string {
  const fmt = (iso: string) => {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return iso;
    return dt.toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };
  return [
    `*AMKA EduLink — ${params.hostelName} Gate Pass Update*`,
    `Dear Parent/Guardian,`,
    `Your ward *${params.studentName}* (${params.enrollmentNo}) has a hostel gate pass (${params.passNo}).`,
    `Type: ${GATE_PASS_TYPE_LABELS[params.passType] || params.passType}`,
    `Destination: ${params.destination}`,
    `Out Time: ${fmt(params.outDatetime)}`,
    `Expected Return: ${fmt(params.expectedReturnDatetime)}`,
    `Current Status: *${params.status}*`,
  ].join("\n");
}
