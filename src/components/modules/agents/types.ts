import type { CommissionCalcType } from "@prisma/client";

export type EnquiryStatus = "PENDING" | "CONTACTED" | "APPROVED" | "REJECTED";
export type AgentStatus = "ACTIVE" | "SUSPENDED" | "INACTIVE";
export type UnlockTrigger =
  | "ON_ADMISSION_CONFIRMED"
  | "ON_MIN_FEE_PAID"
  | "ON_FULL_YEAR1_FEE_PAID";

export interface CollegeOption {
  id: string;
  name: string;
  code: string;
}

export interface CourseOption {
  id: string;
  name: string;
  code: string;
  collegeId: string;
}

export interface SessionOption {
  id: string;
  label: string;
  collegeId: string | null;
  isCurrent?: boolean;
}

export interface AccountBookOption {
  id: string;
  name: string;
  bookType: string;
  currentBalance: number;
  college?: { name: string; code: string } | null;
}

export interface AgentRow {
  id: string;
  userId: string;
  agentCode: string;
  referralSlug: string;
  referralUrl: string;
  agencyName: string;
  whatsappPhone: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  collegeScopeMode: "ALL_COLLEGES" | "SELECTED_COLLEGES";
  allowedCollegeIds: string[];
  colleges: CollegeOption[];
  panNumber: string | null;
  panMasked: string | null;
  bankName: string | null;
  accountHolderName: string | null;
  bankAccountNo: string | null;
  bankAccountMasked: string | null;
  ifscCode: string | null;
  upiId: string | null;
  tdsApplicable: boolean;
  tdsRatePct: number;
  status: AgentStatus;
  notes: string | null;
  isActive: boolean;
  interestedCourseNames?: string[];
  user: {
    id: string;
    fullName: string;
    email: string;
    phone: string | null;
    isActive: boolean;
    showInLoginDropdown: boolean;
    lastLoginAt: string | null;
  };
  stats: {
    leads: number;
    applications: number;
    students: number;
    feesCollected: number;
    lockedCommission: number;
    payableCommission: number;
    paidCommission: number;
    payoutCount: number;
    fixedRateValue?: number;
    paidToAmka?: number;
    balanceToAmka?: number;
  };
}

export interface AgentKpis {
  activeAgents: number;
  pendingAgentRequests: number;
  pendingCollegeSubmissions?: number;
  referredLeads: number;
  referredAdmissions: number;
  conversionPct: number;
  totalFixedRateValue?: number;
  totalPaidToAmka?: number;
  lockedCommissions: number;
  netPayableCommissions: number;
  totalDisbursedPayouts: number;
}

export interface AgentEnquiryRow {
  id: string;
  referenceNo: string;
  fullName: string;
  agencyName: string;
  phone: string;
  email: string;
  cityState: string;
  courseIds: string[];
  courseNames: string[];
  experienceIntake: string | null;
  notes: string | null;
  status: EnquiryStatus;
  approvedAgentId: string | null;
  createdAt: string;
}

export interface CommissionRuleRow {
  id: string;
  label: string;
  collegeId: string | null;
  courseId: string | null;
  academicSessionId: string | null;
  agentId: string | null;
  calcType: CommissionCalcType;
  value: number;
  unlockTrigger: UnlockTrigger;
  minFeeThresholdInr: number;
  priorityOrder: number;
  isActive: boolean;
  college: { id: string; name: string; code: string } | null;
  agent: { id: string; agentCode: string; agencyName: string } | null;
  course: { id: string; name: string; code: string } | null;
  academicSession: { id: string; label: string } | null;
}

export interface StudentCommissionRow {
  id: string;
  agentId: string;
  studentId: string;
  collegeId: string;
  courseId: string;
  academicSessionId: string | null;
  grossCommissionInr: number;
  tdsDeductedInr: number;
  netPayableInr: number;
  paidAmountInr: number;
  balancePayableInr: number;
  status: string;
  unlockTrigger: string;
  minFeeThresholdInr: number;
  unlockedAt: string | null;
  remarks: string | null;
  createdAt: string;
  agent: { id: string; agentCode: string; agencyName: string };
  student: {
    id: string;
    fullName: string;
    enrollmentNo: string;
    phone: string;
    status: string;
    feeBilled: number;
    feePaid: number;
    feePending: number;
  };
  college: { id: string; name: string; code: string };
  course: { id: string; name: string; code: string };
  academicSession: { id: string; label: string } | null;
  rule: { id: string; label: string; calcType: string; value: number } | null;
}

export interface AgentPayoutRow {
  id: string;
  payoutVoucherNo: string;
  agentId: string;
  payoutDate: string;
  sourceAccountId: string;
  paymentMode: string;
  referenceUtr: string | null;
  grossAmount: number;
  tdsAmount: number;
  netPaidAmount: number;
  status: string;
  reversalReason: string | null;
  remarks: string | null;
  paidBy: string;
  agent: {
    id: string;
    agentCode: string;
    agencyName: string;
    user: { fullName: string; phone: string | null };
  };
  sourceAccount: { id: string; name: string; bookType: string };
  journalVoucher: { id: string; voucherNo: string } | null;
}

export const TRIGGER_LABELS: Record<string, string> = {
  ON_ADMISSION_CONFIRMED: "On Admission Confirmed",
  ON_MIN_FEE_PAID: "After Min Fee Paid",
  ON_FULL_YEAR1_FEE_PAID: "After Full 1st Year Fee",
};

export const COMMISSION_STATUS_META: Record<
  string,
  { label: string; variant: "warning" | "info" | "success" | "danger" | "default" }
> = {
  LOCKED_WAITING_FEE: { label: "Locked (Waiting Fee)", variant: "warning" },
  PAYABLE: { label: "Payable", variant: "info" },
  PARTIALLY_PAID: { label: "Partially Paid", variant: "warning" },
  PAID: { label: "Paid", variant: "success" },
  ON_HOLD_CANCELLED: { label: "On Hold", variant: "danger" },
};
