"use client";

import * as React from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Ban,
  Camera,
  CheckCircle2,
  CreditCard,
  Download,
  ExternalLink,
  Eye,
  IdCard,
  Loader2,
  Palette,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  UserCheck,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/inputs";
import { Modal } from "@/components/ui/modal";
import { SmartPhotoUploader, type EnhancedPhotoResult } from "@/components/shared/SmartPhotoUploader";
import { AcademicCascadeSelector } from "@/components/shared/AcademicCascadeSelector";
import {
  DEFAULT_BACK_INSTRUCTIONS,
  formatValidityDate,
  ID_CARD_STATUS_META,
  ISSUE_TYPE_LABELS,
} from "@/lib/id-cards-2026";
import {
  DEFAULT_ID_CARD_FIELD_CONFIG,
  resolveIdCardFields,
  sanitizeIdCardFieldConfig,
  type IdCardFieldConfigItem,
} from "@/lib/id-card-fields";
import { cn } from "@/lib/utils";

type TabId = "students" | "faculty" | "register" | "templates";

interface CollegeOpt { id: string; name: string; code: string; address: string | null; contactPhone: string | null }
interface SessionOpt { id: string; label: string; isCurrent: boolean; collegeId: string | null }
interface CourseOpt { id: string; name: string; code: string; collegeId: string; durationMonths: number }

interface IdCardRecord {
  id: string;
  cardNo: string;
  qrToken: string;
  holderType: "STUDENT" | "STAFF";
  studentId: string | null;
  staffId: string | null;
  collegeId: string;
  issueType: string;
  validUntil: string;
  status: string;
  effectiveStatus: "ACTIVE" | "REVOKED" | "LOST" | "EXPIRED";
  printedCount: number;
  issuedAt: string;
  revokedReason: string | null;
  hasPhoto: boolean;
  photoUrl: string | null;
  college: { id: string; code: string; name: string; address: string | null; contactPhone: string | null };
  student: {
    id: string;
    fullName: string;
    enrollmentNo: string;
    phone: string;
    bloodGroup: string | null;
    currentYear: number;
    course: { name: string; code: string };
    hostelAllocations: Array<{ id: string }>;
    transportAllocations: Array<{ id: string }>;
  } | null;
  staff: {
    id: string;
    fullName: string;
    employeeCode: string;
    phone: string;
    designation: string;
    department: string;
    facultyCategory: string;
    bloodGroup: string | null;
  } | null;
}

interface StudentRow {
  id: string;
  fullName: string;
  enrollmentNo: string;
  phone: string;
  bloodGroup: string | null;
  currentYear: number;
  collegeId: string;
  courseId: string;
  sessionId: string;
  hasPhoto: boolean;
  photoUrl: string | null;
  isHosteller: boolean;
  isBusRider: boolean;
  college: { id: string; name: string; code: string };
  course: { id: string; name: string; code: string };
  session: { id: string; label: string };
  activeCard: IdCardRecord | null;
}

interface StaffRow {
  id: string;
  fullName: string;
  employeeCode: string;
  phone: string;
  designation: string;
  department: string;
  facultyCategory: string;
  bloodGroup: string | null;
  collegeId: string | null;
  hasPhoto: boolean;
  photoUrl: string | null;
  college: { id: string; name: string; code: string } | null;
  activeCard: IdCardRecord | null;
}

interface TemplateRow {
  id: string;
  collegeId: string | null;
  cardFor: "STUDENT" | "STAFF";
  orientation: "PORTRAIT" | "LANDSCAPE";
  accentColor: string;
  showBloodGroup: boolean;
  showEmergencyPhone: boolean;
  showHostelBusBadge: boolean;
  backSideInstructions: string | null;
  principalSignatureData: string | null;
  validityLabel: string | null;
  fieldConfigJson?: unknown;
}

function CardPreview({ card, template }: { card: IdCardRecord; template?: TemplateRow | null }) {
  const accent = template?.accentColor || (card.holderType === "STUDENT" ? "#1e3a8a" : "#0f172a");
  const name = card.student?.fullName ?? card.staff?.fullName ?? "Holder";
  const idCode = card.student?.enrollmentNo ?? card.staff?.employeeCode ?? "—";
  const sub = card.student
    ? `${card.student.course.name} (Year ${card.student.currentYear})`
    : `${card.staff?.designation ?? ""} · ${card.staff?.department ?? ""}`;
  const blood = card.student?.bloodGroup ?? card.staff?.bloodGroup;
  const tag = card.student
    ? [card.student.hostelAllocations.length > 0 ? "HOSTELLER" : "", card.student.transportAllocations.length > 0 ? "BUS PASS" : ""].filter(Boolean).join(" · ")
    : "";

  const resolved =
    card.holderType === "STUDENT" && card.student
      ? resolveIdCardFields(
          {
            fullName: name,
            registrationNo: idCode,
            courseAndYear: sub,
            bloodGroup: template?.showBloodGroup === false ? null : blood,
            cardNo: card.cardNo,
            validUntil: card.validUntil,
          },
          template?.fieldConfigJson
        )
      : null;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {/* FRONT */}
      <div className="rounded-xl border border-slate-300 bg-white shadow-md overflow-hidden aspect-[85.6/54] flex flex-col">
        <div style={{ backgroundColor: accent }} className="px-3.5 py-2 text-white flex items-center justify-between">
          <div className="min-w-0">
            <p className="text-[11px] font-bold truncate">{card.college.name}</p>
            <p className="text-[8px] opacity-85">{card.holderType === "STUDENT" ? "STUDENT IDENTITY CARD" : "FACULTY / STAFF ID CARD"}</p>
          </div>
          <span className="rounded bg-white/20 px-2 py-0.5 text-[8px] font-bold">{card.holderType === "STUDENT" ? "STUDENT" : "FACULTY"}</span>
        </div>
        <div className="flex-1 p-3 flex items-center gap-3">
          <div className="h-20 w-16 shrink-0 rounded-md border border-slate-300 bg-slate-100 overflow-hidden flex items-center justify-center">
            {card.photoUrl ? (
              <img src={card.photoUrl} alt={name} className="h-full w-full object-cover" />
            ) : (
              <span className="text-sm font-bold text-slate-400">{name.slice(0, 2).toUpperCase()}</span>
            )}
          </div>
          <div className="min-w-0 text-[10px] space-y-0.5">
            {resolved ? (
              resolved.frontFields.map((f) => (
                <p
                  key={f.key}
                  className={cn(
                    "truncate",
                    f.key === "fullName"
                      ? "text-xs font-bold text-slate-900"
                      : f.key === "registrationNo"
                        ? "font-mono font-bold"
                        : f.key === "bloodGroup"
                          ? "text-red-700 font-semibold"
                          : "text-slate-700"
                  )}
                  style={f.key === "registrationNo" ? { color: accent } : undefined}
                >
                  {f.key !== "fullName" && f.key !== "registrationNo" ? `${f.label}: ` : ""}
                  {f.value}
                </p>
              ))
            ) : (
              <>
                <p className="text-xs font-bold text-slate-900 truncate">{name}</p>
                <p style={{ color: accent }} className="font-mono font-bold">{idCode}</p>
                <p className="text-slate-600 truncate">{sub}</p>
                {blood && <p className="text-red-700 font-semibold">Blood Group: {blood}</p>}
              </>
            )}
            {tag && <p className="text-emerald-700 font-bold text-[9px]">{tag}</p>}
          </div>
        </div>
        <div className="px-3 py-1.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[9px]">
          <span className="font-mono font-bold text-slate-700">{card.cardNo}</span>
          <span className="text-slate-500">{template?.validityLabel || `Valid: ${formatValidityDate(card.validUntil)}`}</span>
        </div>
      </div>

      {/* BACK */}
      <div className="rounded-xl border border-slate-300 bg-white shadow-md overflow-hidden aspect-[85.6/54] flex flex-col">
        <div style={{ backgroundColor: accent }} className="px-3 py-1.5 text-white text-center text-[9px] font-bold tracking-wide">
          TERMS, RULES &amp; RETURN ADDRESS
        </div>
        <div className="flex-1 p-3 text-[9px] text-slate-600 whitespace-pre-line leading-relaxed overflow-hidden">
          {template?.backSideInstructions || DEFAULT_BACK_INSTRUCTIONS}
        </div>
        <div className="px-3 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[9px]">
          <div className="min-w-0 pr-2">
            {card.college.contactPhone && <p className="font-bold text-red-700">Emergency: {card.college.contactPhone}</p>}
            <p className="text-slate-500 truncate">{card.college.address || card.college.name}</p>
          </div>
          <a href={`/verify/id/${card.qrToken}`} target="_blank" rel="noopener noreferrer" className="shrink-0 inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 font-semibold text-blue-900">
            <QrCode className="h-3 w-3" /> Verify QR
          </a>
        </div>
      </div>
    </div>
  );
}

export function IdCardsClient({
  userRole,
  isSuperAdmin,
  canManage,
}: {
  userRole: string;
  isSuperAdmin: boolean;
  canManage: boolean;
  studentProfileId: string | null;
}) {
  const isStudent = userRole === "STUDENT";
  const [tab, setTab] = React.useState<TabId>("students");
  const [loading, setLoading] = React.useState(true);

  const [colleges, setColleges] = React.useState<CollegeOpt[]>([]);
  const [sessions, setSessions] = React.useState<SessionOpt[]>([]);
  const [courses, setCourses] = React.useState<CourseOpt[]>([]);
  const [cards, setCards] = React.useState<IdCardRecord[]>([]);
  const [students, setStudents] = React.useState<StudentRow[]>([]);
  const [staff, setStaff] = React.useState<StaffRow[]>([]);
  const [templates, setTemplates] = React.useState<TemplateRow[]>([]);
  const [kpis, setKpis] = React.useState({
    totalActive: 0,
    studentCardsIssued: 0,
    staffCardsIssued: 0,
    pendingStudents: 0,
    revokedOrReissued: 0,
  });

  // Filters
  const [collegeFilter, setCollegeFilter] = React.useState("");
  const [sessionFilter, setSessionFilter] = React.useState("");
  const [courseFilter, setCourseFilter] = React.useState("");
  const [yearFilter, setYearFilter] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<"ALL" | "ISSUED" | "PENDING">("ALL");
  const [facCatFilter, setFacCatFilter] = React.useState("");
  const [regSearch, setRegSearch] = React.useState("");
  const [bulkLayout, setBulkLayout] = React.useState<"8" | "10">("8");

  const [selectedStudentIds, setSelectedStudentIds] = React.useState<string[]>([]);
  const [selectedStaffIds, setSelectedStaffIds] = React.useState<string[]>([]);
  const [validUntil, setValidUntil] = React.useState(() => {
    const d = new Date();
    d.setFullYear(d.getFullYear() + 1);
    return d.toISOString().slice(0, 10);
  });
  const [issuing, setIssuing] = React.useState(false);

  // Modals
  const [previewCard, setPreviewCard] = React.useState<IdCardRecord | null>(null);
  const [photoTarget, setPhotoTarget] = React.useState<{ type: "STUDENT" | "STAFF"; id: string; name: string } | null>(null);
  const [enhancedPhoto, setEnhancedPhoto] = React.useState<EnhancedPhotoResult | null>(null);
  const [savingPhoto, setSavingPhoto] = React.useState(false);

  const [reissueTarget, setReissueTarget] = React.useState<IdCardRecord | null>(null);
  const [reissueReason, setReissueReason] = React.useState("Damaged / Lost card");
  const [reissueFee, setReissueFee] = React.useState("0");
  const [reissueType, setReissueType] = React.useState<"REISSUE_LOST" | "REISSUE_DAMAGED">("REISSUE_LOST");
  const [reissuing, setReissuing] = React.useState(false);

  // Template customizer state
  const [tplCollegeId, setTplCollegeId] = React.useState("");
  const [tplCardFor, setTplCardFor] = React.useState<"STUDENT" | "STAFF">("STUDENT");
  const [tplForm, setTplForm] = React.useState({
    orientation: "LANDSCAPE" as "PORTRAIT" | "LANDSCAPE",
    accentColor: "#1e3a8a",
    showBloodGroup: true,
    showEmergencyPhone: true,
    showHostelBusBadge: true,
    backSideInstructions: DEFAULT_BACK_INSTRUCTIONS,
    validityLabel: "Valid: 2026–2027",
    principalSignatureData: "" as string | null,
    fieldConfigJson: DEFAULT_ID_CARD_FIELD_CONFIG as IdCardFieldConfigItem[],
  });
  const [savingTpl, setSavingTpl] = React.useState(false);

  const loadAll = React.useCallback(async (colId?: string) => {
    setLoading(true);
    try {
      const qs = colId ? `?collegeId=${encodeURIComponent(colId)}` : "";
      const res = await fetch(`/api/id-cards/meta${qs}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) return void toast.error(json.error || "Failed to load ID cards.");
      setColleges(json.colleges || []);
      setSessions(json.sessions || []);
      setCourses(json.courses || []);
      setCards(json.cards || []);
      setStudents(json.students || []);
      setStaff(json.staff || []);
      setTemplates(json.templates || []);
      if (json.kpis) setKpis(json.kpis);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadAll(collegeFilter);
  }, [loadAll, collegeFilter]);

  React.useEffect(() => {
    const match =
      templates.find((t) => (t.collegeId || "") === tplCollegeId && t.cardFor === tplCardFor) ??
      templates.find((t) => t.collegeId === null && t.cardFor === tplCardFor);
    if (match) {
      setTplForm({
        orientation: match.orientation,
        accentColor: match.accentColor,
        showBloodGroup: match.showBloodGroup,
        showEmergencyPhone: match.showEmergencyPhone,
        showHostelBusBadge: match.showHostelBusBadge,
        backSideInstructions: match.backSideInstructions || DEFAULT_BACK_INSTRUCTIONS,
        validityLabel: match.validityLabel || "",
        principalSignatureData: match.principalSignatureData || "",
        fieldConfigJson: sanitizeIdCardFieldConfig(match.fieldConfigJson),
      });
    }
  }, [templates, tplCollegeId, tplCardFor]);

  const filteredStudents = React.useMemo(
    () =>
      students.filter((s) => {
        if (sessionFilter && s.sessionId !== sessionFilter) return false;
        if (courseFilter && s.courseId !== courseFilter) return false;
        if (yearFilter && s.currentYear !== Number(yearFilter)) return false;
        if (statusFilter === "ISSUED" && !s.activeCard) return false;
        if (statusFilter === "PENDING" && s.activeCard) return false;
        return true;
      }),
    [students, sessionFilter, courseFilter, yearFilter, statusFilter]
  );

  const filteredStaff = React.useMemo(
    () => staff.filter((f) => !facCatFilter || f.facultyCategory === facCatFilter),
    [staff, facCatFilter]
  );

  const filteredRegister = React.useMemo(() => {
    const q = regSearch.trim().toLowerCase();
    return cards.filter(
      (c) =>
        !q ||
        c.cardNo.toLowerCase().includes(q) ||
        (c.student?.fullName || c.staff?.fullName || "").toLowerCase().includes(q) ||
        (c.student?.enrollmentNo || c.staff?.employeeCode || "").toLowerCase().includes(q)
    );
  }, [cards, regSearch]);

  async function issueCards(holderType: "STUDENT" | "STAFF", ids: string[]) {
    if (ids.length === 0) return void toast.error("Select at least one person first.");
    setIssuing(true);
    try {
      const res = await fetch("/api/id-cards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ holderType, holderIds: ids, validUntil, issueType: "NEW" }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Could not issue cards.");
      toast.success(json.message || "ID cards issued!");
      setSelectedStudentIds([]);
      setSelectedStaffIds([]);
      await loadAll(collegeFilter);
    } finally {
      setIssuing(false);
    }
  }

  async function attachEnhancedPhoto() {
    if (!photoTarget || !enhancedPhoto) return;
    setSavingPhoto(true);
    try {
      const res = await fetch("/api/id-cards/attach-photo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          holderType: photoTarget.type,
          holderId: photoTarget.id,
          storageDriver: enhancedPhoto.storageDriver,
          storageKey: enhancedPhoto.storageKey,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Photo attach failed.");
      toast.success("Enhanced photo saved to ID Card profile!");
      setPhotoTarget(null);
      setEnhancedPhoto(null);
      await loadAll(collegeFilter);
    } finally {
      setSavingPhoto(false);
    }
  }

  async function revokeCard(card: IdCardRecord, action: "REVOKE" | "LOST") {
    const reason = prompt(`Reason to mark ${card.cardNo} as ${action}?`, action === "LOST" ? "Reported lost by holder" : "Revoked by Admin");
    if (reason === null) return;
    const res = await fetch(`/api/id-cards/${card.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, reason }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return void toast.error(json.error || "Revoke failed.");
    toast.success(json.message || "Card invalidated!");
    await loadAll(collegeFilter);
  }

  async function submitReissue(e: React.FormEvent) {
    e.preventDefault();
    if (!reissueTarget) return;
    setReissuing(true);
    try {
      const res = await fetch(`/api/id-cards/${reissueTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "REISSUE",
          issueType: reissueType,
          reason: reissueReason,
          duplicateCardFee: Number(reissueFee || 0),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Reissue failed.");
      toast.success(json.message || "Reissued card!");
      setReissueTarget(null);
      await loadAll(collegeFilter);
    } finally {
      setReissuing(false);
    }
  }

  async function deleteCard(id: string, cardNo: string) {
    if (!confirm(`Permanently delete ID card record ${cardNo}?`)) return;
    const res = await fetch(`/api/id-cards/${id}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return void toast.error(json.error || "Delete failed.");
    toast.success("ID card deleted.");
    await loadAll(collegeFilter);
  }

  async function handleSignatureFile(file: File | undefined) {
    if (!file) return;
    if (!["image/png", "image/jpeg"].includes(file.type)) {
      return void toast.error("Signature must be PNG or JPG.");
    }
    if (file.size > 900 * 1024) {
      return void toast.error("Signature must be under 900 KB.");
    }
    const reader = new FileReader();
    reader.onload = () => setTplForm((f) => ({ ...f, principalSignatureData: String(reader.result || "") }));
    reader.readAsDataURL(file);
  }

  async function saveTemplate(e: React.FormEvent) {
    e.preventDefault();
    setSavingTpl(true);
    try {
      const res = await fetch("/api/id-cards/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collegeId: tplCollegeId || null,
          cardFor: tplCardFor,
          ...tplForm,
          principalSignatureData: tplForm.principalSignatureData || null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return void toast.error(json.error || "Could not save template.");
      toast.success("ID Card template saved!");
      await loadAll(collegeFilter);
    } finally {
      setSavingTpl(false);
    }
  }

  function bulkPrint(cardIds: string[]) {
    if (cardIds.length === 0) return void toast.error("Select holders who already have issued cards.");
    window.open(`/api/pdf/id-cards/bulk?ids=${encodeURIComponent(cardIds.join(","))}&layout=${bulkLayout}`, "_blank");
  }

  // Student Self-Service Digital ID Portal
  if (isStudent) {
    const myCard = cards.find((c) => c.effectiveStatus === "ACTIVE") ?? cards[0] ?? null;
    const tpl = myCard
      ? templates.find((t) => t.collegeId === myCard.collegeId && t.cardFor === "STUDENT") ??
        templates.find((t) => t.collegeId === null && t.cardFor === "STUDENT")
      : null;
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold text-slate-900">My Digital Smart ID Card</h1>
        {!myCard ? (
          <Card className="p-10 text-center text-sm text-slate-500">Your ID card has not been issued yet. Contact the Admin Office.</Card>
        ) : (
          <Card className="p-6 space-y-4">
            <CardPreview card={myCard} template={tpl} />
            <div className="flex flex-wrap gap-2">
              <a href={`/api/pdf/id-cards/${myCard.id}?format=cr80`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800">
                <Download className="h-4 w-4" /> Download CR80 PVC PDF
              </a>
              <a href={`/verify/id/${myCard.qrToken}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50">
                <ExternalLink className="h-4 w-4" /> Open Live QR Verification
              </a>
            </div>
          </Card>
        )}
      </div>
    );
  }

  const selectedStudentCardIds = students.filter((s) => selectedStudentIds.includes(s.id) && s.activeCard).map((s) => s.activeCard!.id);
  const selectedStaffCardIds = staff.filter((f) => selectedStaffIds.includes(f.id) && f.activeCard).map((f) => f.activeCard!.id);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <IdCard className="h-7 w-7 text-blue-900" /> Smart QR ID Card System
          </h1>
          <p className="text-sm text-slate-600">
            Generate CR80 PVC &amp; Bulk A4 printable ID cards with Cloudinary AI photos, live QR verification, reissue tracking &amp; college templates.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isSuperAdmin && (
            <Select value={collegeFilter} onChange={(e) => setCollegeFilter(e.target.value)} className="h-9 text-xs w-52">
              <option value="">All Affiliated Colleges</option>
              {colleges.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}
            </Select>
          )}
          <Button variant="outline" size="sm" onClick={() => loadAll(collegeFilter)} disabled={loading}>
            <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} /> Refresh
          </Button>
        </div>
      </div>

      {/* 5 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          { label: "Total Active Cards", value: kpis.totalActive, color: "text-blue-900", bg: "bg-blue-50", icon: CreditCard },
          { label: "Student Cards Issued", value: kpis.studentCardsIssued, color: "text-indigo-800", bg: "bg-indigo-50", icon: Users },
          { label: "Faculty / Staff Cards", value: kpis.staffCardsIssued, color: "text-emerald-800", bg: "bg-emerald-50", icon: UserCheck },
          { label: "Students Pending Card", value: kpis.pendingStudents, color: "text-amber-700", bg: "bg-amber-50", icon: AlertTriangle },
          { label: "Revoked / Reissued", value: kpis.revokedOrReissued, color: "text-red-700", bg: "bg-red-50", icon: Ban },
        ].map((k) => {
          const Icon = k.icon;
          return (
            <Card key={k.label} className="p-4 flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-medium text-slate-500">{k.label}</p>
                <p className={cn("text-2xl font-bold mt-1 tabular-nums", k.color)}>{k.value}</p>
              </div>
              <div className={cn("h-9 w-9 rounded-xl flex items-center justify-center shrink-0", k.bg, k.color)}><Icon className="h-5 w-5" /></div>
            </Card>
          );
        })}
      </div>

      {/* 4 Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {(
          [
            { id: "students", label: "1. Student ID Cards", icon: Users },
            { id: "faculty", label: "2. Faculty & Staff Cards", icon: UserCheck },
            { id: "register", label: "3. Issued Register & Revoke", icon: CheckCircle2 },
            ...(isSuperAdmin ? [{ id: "templates" as TabId, label: "4. Card Template Customizer", icon: Palette }] : []),
          ] as Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map((t) => {
          const Icon = t.icon;
          return (
            <button key={t.id} type="button" onClick={() => setTab(t.id)} className={cn("inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer", tab === t.id ? "bg-blue-900 text-white" : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50")}>
              <Icon className="h-3.5 w-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Student ID Cards */}
      {tab === "students" && (
        <Card className="p-5 space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-6 gap-2.5 items-end">
            <div className="lg:col-span-3">
              <AcademicCascadeSelector
                showCollege={false}
                showSession
                showCourse
                showYear
                allowAllOption
                value={{
                  collegeId: collegeFilter || "ALL",
                  sessionId: sessionFilter || "ALL",
                  courseId: courseFilter || "ALL",
                  year: yearFilter || "ALL",
                }}
                onChange={(next) => {
                  setSessionFilter(next.sessionId === "ALL" ? "" : next.sessionId);
                  setCourseFilter(next.courseId === "ALL" ? "" : next.courseId);
                  setYearFilter(next.year === "ALL" ? "" : next.year);
                }}
                gridClassName="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
              />
            </div>
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as "ALL" | "ISSUED" | "PENDING")} className="h-9 text-xs">
              <option value="ALL">All Statuses</option>
              <option value="PENDING">Not Issued Yet</option>
              <option value="ISSUED">Issued (Active)</option>
            </Select>
            <Input type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} className="h-8 text-xs" title="Valid Until" />
            <Select value={bulkLayout} onChange={(e) => setBulkLayout(e.target.value as "8" | "10")} className="h-8 text-xs">
              <option value="8">A4: 8 Cards (Front+Back)</option>
              <option value="10">A4: 10 Front Cards</option>
            </Select>
          </div>

          {canManage && selectedStudentIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg bg-blue-50 border border-blue-200 px-3.5 py-2 text-xs">
              <strong className="text-blue-900">{selectedStudentIds.length} student(s) selected</strong>
              <Button size="sm" disabled={issuing} onClick={() => issueCards("STUDENT", selectedStudentIds)}>
                {issuing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <IdCard className="h-3.5 w-3.5" />} Issue Selected Cards
              </Button>
              <Button size="sm" variant="outline" onClick={() => bulkPrint(selectedStudentCardIds)}>
                <Printer className="h-3.5 w-3.5" /> Bulk Print A4 PDF ({selectedStudentCardIds.length})
              </Button>
            </div>
          )}

          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-3 py-2 w-8">
                    <input
                      type="checkbox"
                      checked={filteredStudents.length > 0 && selectedStudentIds.length === filteredStudents.length}
                      onChange={(e) => setSelectedStudentIds(e.target.checked ? filteredStudents.map((s) => s.id) : [])}
                    />
                  </th>
                  <th className="px-3 py-2">Photo &amp; Student</th>
                  <th className="px-3 py-2">Course / Year</th>
                  <th className="px-3 py-2 text-center">Blood</th>
                  <th className="px-3 py-2 text-center">Card Status</th>
                  <th className="px-3 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudents.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        checked={selectedStudentIds.includes(s.id)}
                        onChange={(e) =>
                          setSelectedStudentIds((prev) =>
                            e.target.checked ? [...prev, s.id] : prev.filter((x) => x !== s.id)
                          )
                        }
                      />
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2.5">
                        <div className="h-9 w-8 rounded border border-slate-300 bg-slate-100 overflow-hidden flex items-center justify-center shrink-0">
                          {s.photoUrl ? <img src={s.photoUrl} alt={s.fullName} className="h-full w-full object-cover" /> : <Camera className="h-3.5 w-3.5 text-amber-500" />}
                        </div>
                        <div>
                          <p className="font-semibold text-slate-900">{s.fullName}</p>
                          <p className="font-mono text-[10px] text-slate-500">
                            {s.enrollmentNo} {!s.hasPhoto && <span className="text-amber-700 font-sans font-bold ml-1">• Missing Photo</span>}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2">{s.course.name}<span className="block text-[10px] text-slate-500">Year {s.currentYear} · {s.college.code}</span></td>
                    <td className="px-3 py-2 text-center font-semibold text-red-700">{s.bloodGroup || "—"}</td>
                    <td className="px-3 py-2 text-center">
                      {s.activeCard ? (
                        <Badge variant="success">{s.activeCard.cardNo}</Badge>
                      ) : (
                        <Badge variant="warning">Not Issued</Badge>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap space-x-1">
                      {canManage && (
                        <button type="button" onClick={() => { setEnhancedPhoto(null); setPhotoTarget({ type: "STUDENT", id: s.id, name: s.fullName }); }} className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-900 cursor-pointer">
                          <Camera className="h-3 w-3" /> Photo
                        </button>
                      )}
                      {s.activeCard ? (
                        <>
                          <button type="button" onClick={() => setPreviewCard(s.activeCard)} className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[10px] font-semibold cursor-pointer"><Eye className="h-3 w-3" /> Preview</button>
                          <a href={`/api/pdf/id-cards/${s.activeCard.id}?format=cr80`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded bg-blue-900 px-2 py-1 text-[10px] font-semibold text-white"><Download className="h-3 w-3" /> PVC PDF</a>
                        </>
                      ) : (
                        canManage && (
                          <button type="button" onClick={() => issueCards("STUDENT", [s.id])} className="inline-flex items-center gap-1 rounded bg-blue-900 px-2.5 py-1 text-[10px] font-semibold text-white cursor-pointer">
                            <IdCard className="h-3 w-3" /> Issue Card
                          </button>
                        )
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* TAB 2: Faculty & Staff ID Cards */}
      {tab === "faculty" && (
        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Select value={facCatFilter} onChange={(e) => setFacCatFilter(e.target.value)} className="h-8 text-xs w-52">
              <option value="">All Categories</option>
              <option value="TEACHING">Teaching</option>
              <option value="EXTERNAL_VISITING">Visiting</option>
              <option value="NON_TEACHING">Non-Teaching</option>
            </Select>
            {canManage && selectedStaffIds.length > 0 && (
              <div className="flex gap-2">
                <Button size="sm" disabled={issuing} onClick={() => issueCards("STAFF", selectedStaffIds)}>Issue Selected ({selectedStaffIds.length})</Button>
                <Button size="sm" variant="outline" onClick={() => bulkPrint(selectedStaffCardIds)}>Bulk Print A4 ({selectedStaffCardIds.length})</Button>
              </div>
            )}
          </div>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-3 py-2 w-8">
                    <input type="checkbox" checked={filteredStaff.length > 0 && selectedStaffIds.length === filteredStaff.length} onChange={(e) => setSelectedStaffIds(e.target.checked ? filteredStaff.map((f) => f.id) : [])} />
                  </th>
                  <th className="px-3 py-2">Faculty / Staff</th>
                  <th className="px-3 py-2">Designation / Dept</th>
                  <th className="px-3 py-2 text-center">Card Status</th>
                  <th className="px-3 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStaff.map((f) => (
                  <tr key={f.id}>
                    <td className="px-3 py-2"><input type="checkbox" checked={selectedStaffIds.includes(f.id)} onChange={(e) => setSelectedStaffIds((prev) => e.target.checked ? [...prev, f.id] : prev.filter((x) => x !== f.id))} /></td>
                    <td className="px-3 py-2 font-semibold text-slate-900">{f.fullName}<span className="block font-mono text-[10px] text-slate-500">{f.employeeCode}</span></td>
                    <td className="px-3 py-2">{f.designation}<span className="block text-[10px] text-slate-500">{f.department} · {f.facultyCategory}</span></td>
                    <td className="px-3 py-2 text-center">{f.activeCard ? <Badge variant="success">{f.activeCard.cardNo}</Badge> : <Badge variant="warning">Pending</Badge>}</td>
                    <td className="px-3 py-2 text-right space-x-1 whitespace-nowrap">
                      {canManage && <button type="button" onClick={() => { setEnhancedPhoto(null); setPhotoTarget({ type: "STAFF", id: f.id, name: f.fullName }); }} className="rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[10px] font-semibold cursor-pointer">Photo</button>}
                      {f.activeCard ? (
                        <>
                          <button type="button" onClick={() => setPreviewCard(f.activeCard)} className="rounded border border-slate-300 px-2 py-1 text-[10px] font-semibold cursor-pointer">Preview</button>
                          <a href={`/api/pdf/id-cards/${f.activeCard.id}?format=cr80`} target="_blank" rel="noopener noreferrer" className="rounded bg-slate-900 px-2 py-1 text-[10px] font-semibold text-white">PVC PDF</a>
                        </>
                      ) : (
                        canManage && <button type="button" onClick={() => issueCards("STAFF", [f.id])} className="rounded bg-slate-900 px-2.5 py-1 text-[10px] font-semibold text-white cursor-pointer">Issue Card</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* TAB 3: Issued Register, Reissue & Revoke */}
      {tab === "register" && (
        <Card className="p-5 space-y-4">
          <div className="relative w-72">
            <Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-slate-400" />
            <Input placeholder="Search card no, name, ID..." value={regSearch} onChange={(e) => setRegSearch(e.target.value)} className="pl-8 h-8 text-xs" />
          </div>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-3 py-2">Card No.</th>
                  <th className="px-3 py-2">Holder</th>
                  <th className="px-3 py-2">Issue Type / Prints</th>
                  <th className="px-3 py-2">Valid Until</th>
                  <th className="px-3 py-2 text-center">Status</th>
                  <th className="px-3 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRegister.map((c) => {
                  const st = ID_CARD_STATUS_META[c.effectiveStatus] ?? ID_CARD_STATUS_META.ACTIVE;
                  return (
                    <tr key={c.id}>
                      <td className="px-3 py-2 font-mono font-bold text-blue-900">{c.cardNo}</td>
                      <td className="px-3 py-2 font-semibold">{c.student?.fullName ?? c.staff?.fullName}<span className="block text-[10px] font-normal text-slate-500">{c.holderType === "STUDENT" ? "Student" : "Faculty"} · {c.college.code}</span></td>
                      <td className="px-3 py-2">{ISSUE_TYPE_LABELS[c.issueType] || c.issueType}<span className="block text-[10px] text-slate-500">Printed {c.printedCount}×</span></td>
                      <td className="px-3 py-2">{formatValidityDate(c.validUntil)}</td>
                      <td className="px-3 py-2 text-center"><span className={cn("inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold", st.badgeClass)}>{st.label}</span></td>
                      <td className="px-3 py-2 text-right space-x-1 whitespace-nowrap">
                        <a href={`/verify/id/${c.qrToken}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 rounded border border-slate-300 px-2 py-1 text-[10px] font-semibold text-blue-900"><QrCode className="h-3 w-3" /> QR</a>
                        <a href={`/api/pdf/id-cards/${c.id}?format=cr80`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 rounded border border-slate-300 px-2 py-1 text-[10px] font-semibold"><Download className="h-3 w-3" /> PDF</a>
                        {canManage && c.effectiveStatus === "ACTIVE" && (
                          <>
                            <button type="button" onClick={() => revokeCard(c, "LOST")} className="rounded bg-amber-50 border border-amber-300 px-2 py-1 text-[10px] font-semibold text-amber-900 cursor-pointer">Mark Lost</button>
                            <button type="button" onClick={() => { setReissueTarget(c); setReissueFee("0"); }} className="rounded bg-blue-50 border border-blue-200 px-2 py-1 text-[10px] font-semibold text-blue-900 cursor-pointer"><RotateCcw className="h-3 w-3 inline" /> Reissue</button>
                          </>
                        )}
                        {isSuperAdmin && (
                          <button type="button" onClick={() => deleteCard(c.id, c.cardNo)} className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"><Trash2 className="h-3.5 w-3.5 inline" /></button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* TAB 4: Super Admin Template Customizer */}
      {tab === "templates" && isSuperAdmin && (
        <Card className="p-6 max-w-3xl space-y-4">
          <h2 className="text-base font-bold text-slate-900">College ID Card Template Customizer (Super Admin)</h2>
          <form onSubmit={saveTemplate} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div>
                <AcademicCascadeSelector
                  value={{ collegeId: tplCollegeId || "ALL" }}
                  onChange={(next) =>
                    setTplCollegeId(next.collegeId === "ALL" ? "" : next.collegeId)
                  }
                  showCollege={true}
                  showCourse={false}
                  allowAllOption={true}
                  gridClassName="grid grid-cols-1"
                />
              </div>
              <div><Label>Card For</Label><Select value={tplCardFor} onChange={(e) => setTplCardFor(e.target.value as "STUDENT" | "STAFF")} className="mt-1"><option value="STUDENT">Student Card</option><option value="STAFF">Faculty / Staff Card</option></Select></div>
              <div><Label>Orientation</Label><Select value={tplForm.orientation} onChange={(e) => setTplForm((f) => ({ ...f, orientation: e.target.value as "PORTRAIT" | "LANDSCAPE" }))} className="mt-1"><option value="LANDSCAPE">Landscape (85.6×54mm)</option><option value="PORTRAIT">Portrait (54×85.6mm)</option></Select></div>
              <div><Label>Accent Color</Label><Input type="color" value={tplForm.accentColor} onChange={(e) => setTplForm((f) => ({ ...f, accentColor: e.target.value }))} className="mt-1 h-9 p-1" /></div>
              <div className="sm:col-span-2"><Label>Validity Label</Label><Input placeholder="Valid: 2026–2027" value={tplForm.validityLabel} onChange={(e) => setTplForm((f) => ({ ...f, validityLabel: e.target.value }))} className="mt-1" /></div>
            </div>

            {tplCardFor === "STUDENT" && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Configure ID Card Fields (Click-to-Select · Front / Back · Order)
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      setTplForm((f) => ({ ...f, fieldConfigJson: DEFAULT_ID_CARD_FIELD_CONFIG }))
                    }
                    className="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                  >
                    Reset Defaults
                  </button>
                </div>
                <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                  {tplForm.fieldConfigJson.map((fc, idx) => (
                    <div
                      key={fc.key}
                      className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
                    >
                      <input
                        type="checkbox"
                        checked={fc.enabled}
                        onChange={(e) =>
                          setTplForm((f) => ({
                            ...f,
                            fieldConfigJson: f.fieldConfigJson.map((x) =>
                              x.key === fc.key ? { ...x, enabled: e.target.checked } : x
                            ),
                          }))
                        }
                      />
                      <Input
                        value={fc.label}
                        onChange={(e) =>
                          setTplForm((f) => ({
                            ...f,
                            fieldConfigJson: f.fieldConfigJson.map((x) =>
                              x.key === fc.key ? { ...x, label: e.target.value } : x
                            ),
                          }))
                        }
                        className="h-7 w-44 text-xs"
                      />
                      <Select
                        value={fc.side}
                        onChange={(e) =>
                          setTplForm((f) => ({
                            ...f,
                            fieldConfigJson: f.fieldConfigJson.map((x) =>
                              x.key === fc.key
                                ? { ...x, side: e.target.value as "FRONT" | "BACK" }
                                : x
                            ),
                          }))
                        }
                        className="h-7 w-24 text-xs"
                      >
                        <option value="FRONT">Front</option>
                        <option value="BACK">Back</option>
                      </Select>
                      <div className="ml-auto flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() =>
                            setTplForm((f) => {
                              const arr = [...f.fieldConfigJson];
                              [arr[idx - 1], arr[idx]] = [arr[idx], arr[idx - 1]];
                              return {
                                ...f,
                                fieldConfigJson: arr.map((x, i) => ({ ...x, order: i + 1 })),
                              };
                            })
                          }
                          className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === tplForm.fieldConfigJson.length - 1}
                          onClick={() =>
                            setTplForm((f) => {
                              const arr = [...f.fieldConfigJson];
                              [arr[idx + 1], arr[idx]] = [arr[idx], arr[idx + 1]];
                              return {
                                ...f,
                                fieldConfigJson: arr.map((x, i) => ({ ...x, order: i + 1 })),
                              };
                            })
                          }
                          className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={tplForm.showBloodGroup} onChange={(e) => setTplForm((f) => ({ ...f, showBloodGroup: e.target.checked }))} /> Show Blood Group</label>
              <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={tplForm.showEmergencyPhone} onChange={(e) => setTplForm((f) => ({ ...f, showEmergencyPhone: e.target.checked }))} /> Show Emergency Phone</label>
              <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={tplForm.showHostelBusBadge} onChange={(e) => setTplForm((f) => ({ ...f, showHostelBusBadge: e.target.checked }))} /> Show Hostel/Bus Badge</label>
            </div>
            <div>
              <Label>Back-Side Rules &amp; Return Address</Label>
              <textarea rows={4} value={tplForm.backSideInstructions} onChange={(e) => setTplForm((f) => ({ ...f, backSideInstructions: e.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-xs" />
            </div>
            <div className="space-y-1.5">
              <Label>Principal / Director Signature (Transparent PNG/JPG)</Label>
              <Input type="file" accept="image/png,image/jpeg" onChange={(e) => handleSignatureFile(e.target.files?.[0])} />
              {tplForm.principalSignatureData && <img src={tplForm.principalSignatureData} alt="Signature preview" className="h-12 object-contain border border-slate-200 rounded p-1 bg-white" />}
            </div>
            <Button type="submit" disabled={savingTpl}>{savingTpl ? "Saving..." : "Save Template"}</Button>
          </form>
        </Card>
      )}

      {/* Modal: Live Front & Back Preview */}
      <Modal open={Boolean(previewCard)} onClose={() => setPreviewCard(null)} title={previewCard ? `ID Card Preview — ${previewCard.cardNo}` : ""} size="xl">
        {previewCard && (
          <div className="space-y-4">
            <CardPreview
              card={previewCard}
              template={templates.find((t) => t.collegeId === previewCard.collegeId && t.cardFor === previewCard.holderType) ?? templates.find((t) => t.collegeId === null && t.cardFor === previewCard.holderType)}
            />
            <div className="flex justify-end gap-2">
              <a href={`/api/pdf/id-cards/${previewCard.id}?format=a4`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold">A4 Print PDF</a>
              <a href={`/api/pdf/id-cards/${previewCard.id}?format=cr80`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg bg-blue-900 px-3 py-1.5 text-xs font-semibold text-white"><Download className="h-3.5 w-3.5" /> CR80 PVC PDF</a>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal: SmartPhotoUploader */}
      <Modal open={Boolean(photoTarget)} onClose={() => setPhotoTarget(null)} title={`Upload & Enhance Photo — ${photoTarget?.name || ""}`} size="lg">
        <div className="space-y-4">
          <SmartPhotoUploader
            module={photoTarget?.type === "STUDENT" ? "students" : "faculty"}
            value={enhancedPhoto}
            onEnhanced={setEnhancedPhoto}
            onClear={() => setEnhancedPhoto(null)}
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setPhotoTarget(null)}>Cancel</Button>
            <Button disabled={!enhancedPhoto || savingPhoto} onClick={attachEnhancedPhoto}>{savingPhoto ? "Saving..." : "Save Photo to ID Card"}</Button>
          </div>
        </div>
      </Modal>

      {/* Modal: Reissue */}
      <Modal open={Boolean(reissueTarget)} onClose={() => setReissueTarget(null)} title={`Reissue ID Card — ${reissueTarget?.cardNo || ""}`} size="md">
        <form onSubmit={submitReissue} className="space-y-3 text-xs">
          <p className="text-slate-600">Old QR token will be immediately revoked and a fresh token generated.</p>
          <div><Label>Reissue Type</Label><Select value={reissueType} onChange={(e) => setReissueType(e.target.value as "REISSUE_LOST" | "REISSUE_DAMAGED")} className="mt-1"><option value="REISSUE_LOST">Lost Card Replacement</option><option value="REISSUE_DAMAGED">Damaged Card Replacement</option></Select></div>
          <div><Label>Reason</Label><Input required value={reissueReason} onChange={(e) => setReissueReason(e.target.value)} className="mt-1" /></div>
          {reissueTarget?.holderType === "STUDENT" && (
            <div><Label>Optional Duplicate Card Fee (INR — auto-adds to /fee-collection)</Label><Input type="number" min={0} value={reissueFee} onChange={(e) => setReissueFee(e.target.value)} className="mt-1" /></div>
          )}
          <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={() => setReissueTarget(null)}>Cancel</Button><Button type="submit" disabled={reissuing}>{reissuing ? "Reissuing..." : "Reissue New Card"}</Button></div>
        </form>
      </Modal>
    </div>
  );
}
