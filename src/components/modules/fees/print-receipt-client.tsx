"use client";

import * as React from "react";
import { Download, Printer, Scissors } from "lucide-react";
import { amountToIndianWords } from "@/lib/pdf/number-to-words";

export interface PrintableReceiptProps {
  receiptId: string;
  receiptNo: string;
  dateText: string;
  collegeName: string;
  collegeCode: string;
  collegeAddress: string;
  collegePhone: string;
  collegeEmail: string;
  studentName: string;
  fatherName: string | null;
  enrollmentNo: string;
  courseName: string;
  sessionLabel: string;
  paymentMethod: string;
  referenceNo: string;
  receivedByName: string;
  remarks: string | null;
  status: string;
  voidReason: string | null;
  totalAmount: number;
  totalNetFee?: number;
  totalPaidTillDate?: number;
  remainingBalance?: number;
  logoUrl: string;
  allocations: Array<{ label: string; amount: number }>;
}

function fmtRs(val: number): string {
  return `₹${new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(val)}`;
}

function compactRows(rows: Array<{ label: string; amount: number }>) {
  if (rows.length <= 3) return rows;
  const rest = rows.slice(2);
  const sum = Math.round(rest.reduce((s, r) => s + r.amount, 0) * 100) / 100;
  return [
    ...rows.slice(0, 2),
    { label: `Other Fee Heads (+${rest.length} more)`, amount: sum },
  ];
}

function ReceiptCopyCard({
  data,
  variant,
}: {
  data: PrintableReceiptProps;
  variant: "STUDENT" | "COLLEGE";
}) {
  const isStudent = variant === "STUDENT";
  const rows = compactRows(data.allocations);
  const isCancelled = data.status === "VOIDED" || data.status === "REFUNDED";
  const contactLine = [
    data.collegeAddress,
    data.collegePhone ? `Ph/WA: ${data.collegePhone}` : "",
    data.collegeEmail,
  ]
    .filter(Boolean)
    .join(" | ");

  return (
    <section
      className="relative flex flex-col justify-between overflow-hidden rounded-lg border border-slate-300 bg-white"
      style={{ height: "133mm", boxSizing: "border-box" }}
    >
      {/* Watermark if voided/refunded */}
      {isCancelled && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center"
        >
          <span className="-rotate-12 select-none text-4xl font-extrabold tracking-widest text-red-600/20">
            {data.status === "REFUNDED" ? "REFUNDED / CANCELLED" : "CANCELLED / VOID"}
          </span>
        </div>
      )}

      <div>
        {/* Header */}
        <div
          className={`flex items-center justify-between gap-3 px-4 py-2.5 text-white ${
            isStudent ? "bg-[#1e3a8a]" : "bg-[#0f294a]"
          }`}
          style={{ WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <img
              src={data.logoUrl}
              alt="AMKA EduLink Logo"
              className="h-10 w-10 shrink-0 rounded-md bg-white object-contain p-0.5"
            />
            <div className="min-w-0">
              <p className="text-sm font-extrabold leading-tight tracking-wide">
                AMKA EDULINK
              </p>
              <p className="truncate text-[11px] font-semibold text-blue-100">
                {data.collegeName}
              </p>
              <p className="truncate text-[9px] text-blue-100/90">{contactLine}</p>
            </div>
          </div>
          <span
            className={`shrink-0 rounded border px-3 py-1 text-[11px] font-extrabold tracking-wider ${
              isStudent
                ? "border-blue-300 bg-blue-100 text-blue-950"
                : "border-amber-300 bg-amber-100 text-amber-950"
            }`}
            style={{ WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}
          >
            {isStudent ? "STUDENT COPY" : "COLLEGE COPY"}
          </span>
        </div>

        <div className="px-4 pt-2">
          {/* Metadata Row */}
          <div className="flex items-center justify-between border-b border-slate-200 pb-1.5 text-[10.5px]">
            <div className="flex items-center gap-3">
              <span className="font-extrabold text-slate-900">OFFICIAL FEE RECEIPT</span>
              <span
                className={`font-mono font-bold ${
                  isStudent ? "text-blue-900" : "text-amber-900"
                }`}
              >
                Receipt No: {data.receiptNo}
              </span>
            </div>
            <div className="text-slate-600">
              Date: <strong className="text-slate-900">{data.dateText}</strong> &nbsp;|&nbsp;
              Session: <strong className="text-slate-900">{data.sessionLabel}</strong>
            </div>
          </div>

          {/* Student & Payment Details */}
          <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-[10px]">
            <div>
              <p className="text-[8px] font-bold uppercase tracking-wider text-slate-500">
                Student Name / Father&apos;s Name
              </p>
              <p className="truncate font-bold text-slate-900">{data.studentName}</p>
              <p className="truncate text-[9px] text-slate-600">
                {data.fatherName ? `S/o / D/o: ${data.fatherName}` : `ID: ${data.enrollmentNo}`}
              </p>
            </div>
            <div>
              <p className="text-[8px] font-bold uppercase tracking-wider text-slate-500">
                Student ID / Course
              </p>
              <p className="truncate font-mono font-bold text-slate-900">{data.enrollmentNo}</p>
              <p className="truncate text-[9px] text-slate-600">{data.courseName}</p>
            </div>
            <div>
              <p className="text-[8px] font-bold uppercase tracking-wider text-slate-500">
                Payment Mode &amp; Ref / UTR No.
              </p>
              <p className="truncate font-semibold text-slate-900">
                {data.paymentMethod} &middot; Ref: {data.referenceNo}
              </p>
            </div>
            <div>
              <p className="text-[8px] font-bold uppercase tracking-wider text-slate-500">
                College / Received By
              </p>
              <p className="truncate text-slate-800">
                {data.collegeCode} &middot; By: {data.receivedByName}
              </p>
            </div>
          </div>

          {/* Fee Table */}
          <div className="mt-2 overflow-hidden rounded-sm border border-slate-200">
            <table className="w-full text-[10px]">
              <thead
                className={isStudent ? "bg-blue-50 text-blue-950" : "bg-slate-100 text-slate-900"}
                style={{ WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}
              >
                <tr className="text-[9px] font-bold uppercase">
                  <th className="px-2.5 py-1 text-left">Fee Head / Particulars</th>
                  <th className="px-2.5 py-1 text-right w-32">Amount (INR)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {rows.map((r, i) => (
                  <tr key={i}>
                    <td className="truncate max-w-[360px] px-2.5 py-1 text-slate-900">
                      {r.label}
                    </td>
                    <td className="px-2.5 py-1 text-right font-medium tabular-nums text-slate-900">
                      {fmtRs(r.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Amount Paid Banner */}
          <div
            className="mt-2 flex items-center justify-between rounded bg-slate-900 px-3 py-1.5 text-[11px] font-extrabold text-white"
            style={{ WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}
          >
            <span>AMOUNT PAID NOW</span>
            <span className="tabular-nums">{fmtRs(data.totalAmount)}</span>
          </div>

          <p className="mt-1 truncate px-0.5 text-[9.5px] text-slate-800">
            <strong>Amount in Words:</strong> {amountToIndianWords(data.totalAmount)}
          </p>

          {/* 4-Column Balance Strip */}
          <div className="mt-1.5 grid grid-cols-4 divide-x divide-slate-300 rounded border border-slate-300 bg-slate-50 py-1.5 text-center">
            <div className="px-1">
              <p className="text-[7.5px] font-bold uppercase text-slate-500">Total Net Fee</p>
              <p className="text-[10px] font-bold tabular-nums text-slate-900">
                {data.totalNetFee !== undefined ? fmtRs(data.totalNetFee) : "—"}
              </p>
            </div>
            <div className="px-1">
              <p className="text-[7.5px] font-bold uppercase text-slate-500">Paid Now</p>
              <p className="text-[10px] font-bold tabular-nums text-blue-700">
                {fmtRs(data.totalAmount)}
              </p>
            </div>
            <div className="px-1">
              <p className="text-[7.5px] font-bold uppercase text-slate-500">Paid Till Date</p>
              <p className="text-[10px] font-bold tabular-nums text-emerald-700">
                {data.totalPaidTillDate !== undefined ? fmtRs(data.totalPaidTillDate) : "—"}
              </p>
            </div>
            <div className="px-1">
              <p className="text-[7.5px] font-bold uppercase text-slate-500">Remaining Balance</p>
              <p
                className={`text-[10px] font-bold tabular-nums ${
                  data.remainingBalance !== undefined && data.remainingBalance <= 0.01
                    ? "text-emerald-700"
                    : "text-amber-700"
                }`}
              >
                {data.remainingBalance === undefined
                  ? "—"
                  : data.remainingBalance <= 0.01
                    ? "PAID IN FULL"
                    : fmtRs(data.remainingBalance)}
              </p>
            </div>
          </div>

          {(data.voidReason || data.remarks) && (
            <p
              className={`mt-1 truncate px-0.5 text-[9px] ${
                data.voidReason ? "font-bold text-red-700" : "text-slate-600"
              }`}
            >
              {data.voidReason
                ? `Status Note (${data.status}): ${data.voidReason}`
                : `Remarks: ${data.remarks}`}
            </p>
          )}
        </div>
      </div>

      {/* Signatures & Footer */}
      <div className="px-4 pb-2 pt-3">
        <div className="flex items-end justify-between text-[9px]">
          <div className="w-44 border-t border-slate-400 pt-1 text-center font-semibold text-slate-700">
            Student / Depositor Signature
          </div>
          <div className="w-56 border-t border-slate-400 pt-1 text-center">
            <p className="font-semibold text-slate-700">
              Cashier / Authorized Signatory (with Seal)
            </p>
            <p className="text-[8px] text-slate-500">Received By: {data.receivedByName}</p>
          </div>
        </div>
        <p className="mt-1.5 text-center text-[8px] italic text-slate-500">
          Subject to realization in case of Cheque/Online Transfer. &middot; AMKA EduLink
          Official Fee Receipt ({data.collegeCode})
        </p>
      </div>
    </section>
  );
}

export function PrintReceiptClient({ data }: { data: PrintableReceiptProps }) {
  return (
    <div className="min-h-screen bg-slate-100 py-4 print:bg-white print:py-0">
      <style jsx global>{`
        @page {
          size: A4 portrait;
          margin: 8mm;
        }
        @media print {
          body {
            background: #ffffff !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
        }
      `}</style>

      {/* Toolbar (hidden when printing) */}
      <div className="mx-auto mb-3 flex max-w-[194mm] flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 shadow-sm print:hidden">
        <div>
          <p className="text-sm font-bold text-slate-900">
            Dual-Copy A4 Fee Receipt — {data.receiptNo}
          </p>
          <p className="text-xs text-slate-500">
            Fits both STUDENT COPY (top) &amp; COLLEGE COPY (bottom) on 1 A4 Portrait page.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <a
            href={`/api/pdf/receipts/${data.receiptId}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" /> Download PDF
          </a>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" /> Print A4 Now
          </button>
        </div>
      </div>

      {/* Strict A4 Sheet Container (194mm wide inside 8mm margins = 210mm) */}
      <div
        className="mx-auto bg-white p-0 shadow-lg print:shadow-none"
        style={{ width: "194mm", maxWidth: "100%" }}
      >
        <ReceiptCopyCard data={data} variant="STUDENT" />

        {/* Center Cut Divider */}
        <div
          className="relative flex items-center justify-center"
          style={{ height: "12mm" }}
        >
          <div className="w-full border-t border-dashed border-slate-500" />
          <span className="absolute inline-flex items-center gap-1.5 bg-white px-3 text-[9.5px] font-bold tracking-widest text-slate-600">
            <Scissors className="h-3.5 w-3.5 text-slate-500" />
            - - - CUT HERE - - -
          </span>
        </div>

        <ReceiptCopyCard data={data} variant="COLLEGE" />
      </div>
    </div>
  );
}
