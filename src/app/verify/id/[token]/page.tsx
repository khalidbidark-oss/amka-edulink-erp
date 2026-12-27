import Link from "next/link";
import { CheckCircle2, ShieldAlert, ShieldCheck, XCircle } from "lucide-react";
import { db } from "@/lib/db";
import { computeEffectiveCardStatus, formatValidityDate } from "@/lib/id-cards-2026";
import { getPublicSiteSettings } from "@/lib/site-settings";

export const dynamic = "force-dynamic";

export default async function VerifyIdCardPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const [card, site] = await Promise.all([
    db.idCard.findUnique({
      where: { qrToken: token },
      include: {
        college: { select: { name: true, code: true } },
        student: {
          select: {
            fullName: true,
            enrollmentNo: true,
            currentYear: true,
            photoKey: true,
            course: { select: { name: true } },
          },
        },
        staff: {
          select: {
            fullName: true,
            employeeCode: true,
            designation: true,
            department: true,
            photoKey: true,
          },
        },
      },
    }),
    getPublicSiteSettings().catch(() => ({ brandName: "AMKA EduLink", logoUrl: "/logo.svg" })),
  ]);

  if (!card) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl bg-white border border-red-200 shadow-lg p-6 text-center space-y-4">
          <div className="mx-auto h-14 w-14 rounded-full bg-red-100 text-red-600 flex items-center justify-center">
            <XCircle className="h-8 w-8" />
          </div>
          <h1 className="text-xl font-bold text-red-700">CARD REVOKED / INVALID ✕</h1>
          <p className="text-sm text-slate-600">
            This QR code does not match any official {site.brandName} ID card record.
          </p>
          <Link href="/" className="inline-block text-xs font-semibold text-blue-800 hover:underline">
            Return to {site.brandName} Home
          </Link>
        </div>
      </div>
    );
  }

  const effectiveStatus = computeEffectiveCardStatus(card);
  const isValid = effectiveStatus === "ACTIVE";
  const name = card.student?.fullName ?? card.staff?.fullName ?? "Card Holder";
  const idCode = card.student?.enrollmentNo ?? card.staff?.employeeCode ?? "—";
  const sub = card.student
    ? `${card.student.course.name} — Year ${card.student.currentYear}`
    : `${card.staff?.designation ?? ""} · ${card.staff?.department ?? ""}`;
  const hasPhoto = Boolean(card.student?.photoKey || card.staff?.photoKey);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-100 via-blue-50/40 to-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden">
        {/* Top Banner */}
        <div className={`px-6 py-5 text-white ${isValid ? "bg-emerald-700" : "bg-red-700"}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {isValid ? <CheckCircle2 className="h-6 w-6" /> : <ShieldAlert className="h-6 w-6" />}
              <span className="font-bold text-base tracking-wide">
                {isValid ? "VERIFIED ACTIVE ID ✓" : `CARD ${effectiveStatus} / INVALID ✕`}
              </span>
            </div>
            <ShieldCheck className="h-5 w-5 opacity-80" />
          </div>
          <p className="text-xs opacity-90 mt-1">{site.brandName} Official Verification Portal</p>
        </div>

        {/* Body — strictly safe public identity fields only (NO Aadhaar, address, salary, or fee dues) */}
        <div className="p-6 space-y-5">
          <div className="flex items-center gap-4">
            <div className="h-24 w-20 shrink-0 rounded-xl border border-slate-200 bg-slate-100 overflow-hidden flex items-center justify-center">
              {isValid && hasPhoto ? (
                <img src={`/api/public/id-photo/${token}`} alt={name} className="h-full w-full object-cover" />
              ) : (
                <span className="text-xl font-bold text-slate-400">
                  {name.split(" ").slice(0, 2).map((p) => p[0] ?? "").join("").toUpperCase()}
                </span>
              )}
            </div>
            <div className="min-w-0 space-y-1">
              <span className="inline-block rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-[10px] font-bold text-blue-900">
                {card.holderType === "STUDENT" ? "STUDENT" : "FACULTY / STAFF"}
              </span>
              <h2 className="text-lg font-bold text-slate-900 truncate">{name}</h2>
              <p className="text-xs font-mono font-semibold text-blue-800">{idCode}</p>
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-200 divide-y divide-slate-200 text-xs">
            <div className="flex justify-between px-3.5 py-2.5 gap-2">
              <span className="text-slate-500">Institution</span>
              <strong className="text-slate-900 text-right">{card.college.name} ({card.college.code})</strong>
            </div>
            <div className="flex justify-between px-3.5 py-2.5 gap-2">
              <span className="text-slate-500">{card.holderType === "STUDENT" ? "Course & Year" : "Designation & Dept"}</span>
              <strong className="text-slate-900 text-right">{sub}</strong>
            </div>
            <div className="flex justify-between px-3.5 py-2.5 gap-2">
              <span className="text-slate-500">ID Card No.</span>
              <strong className="font-mono text-slate-900">{card.cardNo}</strong>
            </div>
            <div className="flex justify-between px-3.5 py-2.5 gap-2">
              <span className="text-slate-500">Valid Until</span>
              <strong className={isValid ? "text-emerald-700" : "text-red-700"}>{formatValidityDate(card.validUntil)}</strong>
            </div>
            {!isValid && card.revokedReason && (
              <div className="px-3.5 py-2.5 text-red-700 font-medium">
                Note: {card.revokedReason}
              </div>
            )}
          </div>

          <p className="text-[11px] text-center text-slate-500">
            For security, personal contact numbers, home address, Aadhaar, and financial records are never displayed publicly.
          </p>
        </div>
      </div>
    </div>
  );
}
