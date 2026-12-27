export const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const;

export const MONTH_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const;

export function formatMonthYear(month: number, year: number): string {
  const m = Math.min(12, Math.max(1, month || 1));
  return `${MONTH_NAMES[m - 1]} ${year}`;
}

export function computeLiveCtcPreview(input: {
  basicPay: number;
  hra: number;
  da: number;
  conveyance: number;
  specialAllowance: number;
  pfEnabled: boolean;
  pfPercent: number;
  esiEnabled: boolean;
  esiPercent: number;
  ptEnabled: boolean;
  ptAmount: number;
  tdsPercent: number;
}) {
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const gross = r2(
    Math.max(0, input.basicPay) +
      Math.max(0, input.hra) +
      Math.max(0, input.da) +
      Math.max(0, input.conveyance) +
      Math.max(0, input.specialAllowance)
  );
  const empPf = input.pfEnabled ? r2((input.basicPay * input.pfPercent) / 100) : 0;
  const erPf = input.pfEnabled ? r2((input.basicPay * 12) / 100) : 0;
  const esiOk = input.esiEnabled && gross <= 21000;
  const empEsi = esiOk ? r2((gross * input.esiPercent) / 100) : 0;
  const erEsi = esiOk ? r2((gross * 3.25) / 100) : 0;
  const pt = input.ptEnabled && gross >= 25000 ? r2(input.ptAmount || 200) : 0;
  const tds = r2((gross * input.tdsPercent) / 100);
  const totalDed = r2(empPf + empEsi + pt + tds);
  const net = Math.max(0, r2(gross - totalDed));
  const monthlyCtc = r2(gross + erPf + erEsi);
  const annualCtc = r2(monthlyCtc * 12);
  return { gross, empPf, erPf, empEsi, erEsi, pt, tds, totalDed, net, monthlyCtc, annualCtc, esiOk };
}

export function buildPayslipWhatsAppText(params: {
  collegeName: string;
  employeeName: string;
  employeeCode: string;
  monthYear: string;
  grossSalary: number;
  deductions: number;
  netSalary: number;
  status: string;
}): string {
  return [
    `*${params.collegeName} — Salary Payslip (${params.monthYear})*`,
    `Dear ${params.employeeName} (${params.employeeCode}),`,
    `Gross Earnings: *₹${Math.round(params.grossSalary).toLocaleString("en-IN")}*`,
    `Total Deductions: ₹${Math.round(params.deductions).toLocaleString("en-IN")}`,
    `Net Salary Payable: *₹${Math.round(params.netSalary).toLocaleString("en-IN")}*`,
    `Status: ${params.status}`,
    `Download your official PDF payslip from the AMKA EduLink Staff Portal.`,
  ].join("\n");
}
