import { getIstDateKey } from "@/lib/ist-date";

export interface FinancialYearRange {
  label: string;
  startYear: number;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
}

export function getFinancialYearForDate(dateKey: string = getIstDateKey()): FinancialYearRange {
  const year = Number(dateKey.slice(0, 4)) || new Date().getFullYear();
  const month = Number(dateKey.slice(5, 7)) || new Date().getMonth() + 1;
  const startYear = month >= 4 ? year : year - 1;
  const endShort = String(startYear + 1).slice(-2);
  return {
    label: `FY ${startYear}-${endShort}`,
    startYear,
    startDate: `${startYear}-04-01`,
    endDate: `${startYear + 1}-03-31`,
  };
}

export function parseFinancialYear(fyLabel: string | null | undefined): FinancialYearRange {
  if (fyLabel) {
    const m = fyLabel.trim().match(/(\d{4})/);
    if (m) {
      const startYear = Number(m[1]);
      if (startYear >= 2020 && startYear <= 2100) {
        return {
          label: `FY ${startYear}-${String(startYear + 1).slice(-2)}`,
          startYear,
          startDate: `${startYear}-04-01`,
          endDate: `${startYear + 1}-03-31`,
        };
      }
    }
  }
  return getFinancialYearForDate();
}

export function listFinancialYears(): FinancialYearRange[] {
  const current = getFinancialYearForDate();
  return [current.startYear + 1, current.startYear, current.startYear - 1, current.startYear - 2].map(
    (y) => ({
      label: `FY ${y}-${String(y + 1).slice(-2)}`,
      startYear: y,
      startDate: `${y}-04-01`,
      endDate: `${y + 1}-03-31`,
    })
  );
}

export const CASH_ISSUE_TYPE_LABELS: Record<string, string> = {
  PETTY_CASH_FLOAT: "Petty Cash Float",
  COLLEGE_CASH_ADVANCE: "College Cash Advance",
  EVENT_INSPECTION_CASH: "Inspection / Event Cash",
  STAFF_IMPREST: "Staff Imprest",
};

export const CASH_ISSUE_STATUS_META: Record<string, { label: string; badgeClass: string }> = {
  ISSUED: { label: "Issued", badgeClass: "bg-blue-50 text-blue-800 border-blue-200" },
  ACKNOWLEDGED: { label: "Acknowledged", badgeClass: "bg-indigo-50 text-indigo-800 border-indigo-200" },
  SETTLED: { label: "Settled", badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  CANCELLED: { label: "Cancelled", badgeClass: "bg-red-50 text-red-700 border-red-200" },
};

export const PAYMENT_MODE_LABELS: Record<string, string> = {
  CASH: "Cash",
  UPI: "UPI",
  BANK_TRANSFER: "Bank Transfer",
  CHEQUE: "Cheque",
};

export function maskAccountNumber(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/\s+/g, "");
  if (!cleaned) return null;
  if (cleaned.length <= 4) return cleaned;
  return `••••${cleaned.slice(-4)}`;
}

export function isValidIfsc(code: string | null | undefined): boolean {
  if (!code || !code.trim()) return true;
  return /^[A-Z]{4}0[A-Z0-9]{6}$/.test(code.trim().toUpperCase());
}

const ONES = [
  "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
  "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function twoDigitsToWords(n: number): string {
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return `${TENS[t]}${o ? ` ${ONES[o]}` : ""}`;
}

function threeDigitsToWords(n: number): string {
  const h = Math.floor(n / 100);
  const rem = n % 100;
  const parts: string[] = [];
  if (h) parts.push(`${ONES[h]} Hundred`);
  if (rem) parts.push(twoDigitsToWords(rem));
  return parts.join(" ");
}

export function amountToIndianWords(amount: number): string {
  const abs = Math.round(Math.abs(amount || 0));
  if (abs === 0) return "Rupees Zero Only";
  const crore = Math.floor(abs / 10000000);
  const lakh = Math.floor((abs % 10000000) / 100000);
  const thousand = Math.floor((abs % 100000) / 1000);
  const rest = abs % 1000;
  const parts: string[] = [];
  if (crore) parts.push(`${threeDigitsToWords(crore)} Crore`);
  if (lakh) parts.push(`${twoDigitsToWords(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigitsToWords(thousand)} Thousand`);
  if (rest) parts.push(threeDigitsToWords(rest));
  return `Rupees ${parts.join(" ")} Only`;
}
