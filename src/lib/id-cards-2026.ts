export const ID_CARD_STATUS_META: Record<string, { label: string; badgeClass: string }> = {
  ACTIVE: { label: "Active ✓", badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  REVOKED: { label: "Revoked", badgeClass: "bg-red-50 text-red-700 border-red-200" },
  LOST: { label: "Lost", badgeClass: "bg-red-50 text-red-700 border-red-200" },
  EXPIRED: { label: "Expired", badgeClass: "bg-amber-50 text-amber-800 border-amber-200" },
};

export const ISSUE_TYPE_LABELS: Record<string, string> = {
  NEW: "New Issue",
  REISSUE_LOST: "Reissue (Lost)",
  REISSUE_DAMAGED: "Reissue (Damaged)",
  RENEWAL: "Renewal",
};

export const DEFAULT_BACK_INSTRUCTIONS =
  "1. This card is the property of the institution and must be carried inside campus & clinical postings.\n" +
  "2. Non-transferable. Loss must be reported immediately to the Admin Office for QR revocation.\n" +
  "3. If found, please return to AMKA EduLink Administrative Office / Affiliated College Principal.";

export function computeEffectiveCardStatus(card: {
  status: string;
  validUntil: Date | string;
}): "ACTIVE" | "REVOKED" | "LOST" | "EXPIRED" {
  const st = String(card.status || "ACTIVE").toUpperCase();
  if (st === "REVOKED") return "REVOKED";
  if (st === "LOST") return "LOST";
  const dt = typeof card.validUntil === "string" ? new Date(card.validUntil) : card.validUntil;
  if (!Number.isNaN(dt.getTime())) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (dt < today) return "EXPIRED";
  }
  return "ACTIVE";
}

export function formatValidityDate(d: Date | string | null | undefined): string {
  if (!d) return "—";
  const dt = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(dt.getTime())) return "—";
  return dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}
